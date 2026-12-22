"""Hosted evidence contracts, exercised without Docker or model calls."""
import csv
import hashlib
import importlib.util
import json
import runpy
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

spec = importlib.util.spec_from_file_location("evidence", Path(__file__).resolve().parents[1] / "ci/verify-run.py")
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


def finished_trial(**fields):
    """The part of a Curiocity trial.json that says the work was accepted."""
    return dict(fields, status="passed", checkpoints=[{"action": "follow-up"}, {"action": "finish"}])


class HostedEvidence(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        collector_path = evidence.SALEOR / "scripts/collect-results.py"
        override = patch.object(evidence, "SALEOR", root)
        override.start()
        self.addCleanup(override.stop)
        (root / "scripts").mkdir()
        shutil.copyfile(collector_path, root / "scripts/collect-results.py")
        self.run_dir = root / "run"
        self.judge = self.run_dir / "session/judge-scores/attempt"
        self.engine = self.run_dir / "session/curiocity"
        self.artifact = root / "artifact"
        self.csv = self.run_dir / "session/runs.csv"
        self.summary = self.run_dir / "session/summary.md"
        self.trial = self.engine / "run-now/trials" / evidence.CASE / "claude-code/1/trial.json"
        self.trial.parent.mkdir(parents=True)
        self.judge.mkdir(parents=True)
        session = str(uuid4())
        self.trial.write_text(json.dumps(finished_trial(case=evidence.CASE, agent="claude-code", repeat=1,
            evaluators=[{"metrics": [{"name": m, "value": 100} for m in evidence.METRICS]}])))
        self.trial.with_name("raw-transcript.jsonl").write_text(json.dumps({"sessionId": session}))
        (self.run_dir / "agent-session-id").write_text(session)
        (self.run_dir / "session/controller-state.json").write_text('{"endStatus":"done"}')
        for file in ("agent-report.md", "tokens.md", "saleor.diff", "saleor-dashboard.diff", "react-storefront.diff",
                     "isolation.txt", "session/usage-t1.json", "session/usage-t2.json",
                     "session/step03-verification-reply.md", "session/step03-verification.json", f"session/{session}.jsonl"):
            (self.run_dir / file).write_text("fixture")

        score = self.judge / "judge-small-storage-conditions-claude-code-S-CC-06-2026-01-01.json"
        score.write_text(json.dumps({"runs": {"rosetta-flow": {"totals": dict.fromkeys(evidence.SCORES, 0), "objections": []}}}))
        (self.judge / ".judge-controller-state.json").write_text(json.dumps({"attempt": str(uuid4()), "endStatus": "done",
            "validation": {"id": "proof", "completedAt": 1, "scoreDigest": hashlib.sha256(score.read_bytes()).hexdigest()}}))
        self.nested = self.run_dir / "session/judge-session/run-now/trials/judge/claude-code/1/trial.json"
        self.nested.parent.mkdir(parents=True)
        self.nested.write_text(json.dumps(finished_trial()))

        collector = runpy.run_path(str(root / "scripts/collect-results.py"))
        fields = dict.fromkeys(collector["REQUIRED"], "0")
        fields.update(run_id="S-CC-06", status="done", runner="claude-code", verified_in_code="0/4",
                      t1_cost_usd="0", t2_cost_usd="0", hidden_total="4")
        fields.update({"judge_" + k: "0" for k in evidence.SCORES})
        timeline = ["prompt", "T1", "hidden-check", "T2", "post-prompt"]
        (self.run_dir / "report.md").write_text("---\n" + "".join(f"{k}: {v}\n" for k, v in fields.items()) +
            "---\n" + "".join(f"| {i} | 12:00 | {kind} | fixture |\n" for i, kind in enumerate(timeline)))
        row, = collector["load"](report=self.run_dir / "report.md")[0]
        with self.csv.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, row.keys())
            writer.writeheader()
            writer.writerow(row)
        self.summary.write_text("\n".join(collector["per_run_table"]([row])))

    def verify(self):
        evidence.verify(self.engine, self.artifact, self.run_dir)

    def test_completed_zero_score(self):
        self.verify()
        self.assertTrue((self.artifact / "judge/controller-state.json").is_file())

    def test_prior_session(self):
        (self.run_dir / "agent-session-id").write_text(str(uuid4()))
        with self.assertRaisesRegex(ValueError, "current engine transcript"):
            self.verify()
        self.assertFalse((self.artifact / "report.md").exists())

    def test_missing_judge(self):
        trial = json.loads(self.trial.read_text())
        for metric in trial["evaluators"][0]["metrics"]:
            if metric["name"] == "judge_published":
                metric["value"] = 0
        self.trial.write_text(json.dumps(trial))
        with self.assertRaisesRegex(ValueError, "judge_published"):
            self.verify()
        self.assertTrue((self.artifact / "session/curiocity/trial.json").is_file())

    def test_timeout_is_reported_before_the_missing_judge(self):
        self.trial.write_text(json.dumps(dict(case=evidence.CASE, agent="claude-code", repeat=1, status="timeout",
            evaluators=[])))
        shutil.rmtree(self.judge.parent)
        with self.assertRaisesRegex(ValueError, "trial status: timeout"):
            self.verify()
        self.assertTrue((self.artifact / "session/curiocity/trial.json").is_file())

    def test_unfinished_trial(self):
        complete = json.loads(self.trial.read_text())
        for checkpoints in ([{"action": "follow-up"}], []):
            self.trial.write_text(json.dumps(dict(complete, checkpoints=checkpoints)))
            with self.assertRaisesRegex(ValueError, "Trial incomplete"):
                self.verify()

    def test_unfinished_judge_trial(self):
        self.nested.write_text(json.dumps(dict(finished_trial(), status="timeout")))
        with self.assertRaisesRegex(ValueError, "Judge trial incomplete"):
            self.verify()

    def test_stale_summary(self):
        self.summary.write_text("previous attempt")
        with self.assertRaisesRegex(ValueError, "summary"):
            self.verify()

    def test_two_judge_attempts(self):
        (self.judge.parent / "second").mkdir()
        with self.assertRaisesRegex(ValueError, "judge attempt folder"):
            self.verify()

    def test_main_uses_run_dir_defaults(self):
        argv = ["verify-run.py", "--run-dir", str(self.run_dir), "--engine-log", str(self.run_dir / "engine.log"),
                "--artifact-dir", str(self.artifact)]
        (self.run_dir / "engine.log").write_text("log")
        with patch("sys.argv", argv):
            self.assertEqual(evidence.main(), 0)
        self.assertTrue((self.artifact / "verification.json").is_file())
        self.assertTrue((self.artifact / "engine.log").is_file())

    def test_credentials_and_links(self):
        file = self.run_dir / "tokens.md"
        file.write_text("sk-ant-oat01-" + "x" * 24)
        with self.assertRaisesRegex(ValueError, "Credential"):
            self.verify()
        self.assertFalse((self.artifact / file.name).exists())
        file.unlink()
        file.symlink_to(self.summary)
        with self.assertRaisesRegex(ValueError, "linked"):
            self.verify()


if __name__ == "__main__":
    unittest.main()
