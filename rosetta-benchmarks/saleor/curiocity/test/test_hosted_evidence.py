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
        self.run_dir = root / "runs" / evidence.FOLDER
        self.judge = root / "judge"
        self.engine = root / "engine"
        self.artifact = root / "artifact"
        self.csv = root / "runs.csv"
        self.summary = root / "summary.md"
        self.trial = self.engine / "run-now/trials" / evidence.CASE / "claude-code/1/trial.json"
        self.trial.parent.mkdir(parents=True)
        self.judge.mkdir()
        (self.run_dir / "session").mkdir(parents=True)
        session = str(uuid4())
        self.trial.write_text(json.dumps(dict(case=evidence.CASE, agent="claude-code", repeat=1, status="passed",
            controller={"status": "done"}, evaluators=[{"metrics": [{"name": m, "value": 100} for m in evidence.METRICS]}])))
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
        nested = root / "curiocity/judge-session/run-now/trials/judge/claude-code/1/trial.json"
        nested.parent.mkdir(parents=True)
        nested.write_text('{"controller":{"status":"done"}}')

        collector = runpy.run_path(str(root / "scripts/collect-results.py"))
        fields = dict.fromkeys(collector["REQUIRED"], "0")
        fields.update(run_id="S-CC-06", status="done", runner="claude-code", verified_in_code="0/4",
                      t1_cost_usd="0", t2_cost_usd="0", hidden_total="4")
        fields.update({"judge_" + k: "0" for k in evidence.SCORES})
        timeline = ["prompt", "T1", "hidden-check", "T2", "post-prompt"]
        (self.run_dir / "report.md").write_text("---\n" + "".join(f"{k}: {v}\n" for k, v in fields.items()) +
            "---\n" + "".join(f"| {i} | 12:00 | {kind} | fixture |\n" for i, kind in enumerate(timeline)))
        row, = collector["load"]()[0]
        with self.csv.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, row.keys())
            writer.writeheader()
            writer.writerow(row)
        self.summary.write_text("\n".join(collector["per_run_table"]([row])))

    def verify(self):
        evidence.verify(self.engine, self.artifact, self.run_dir, self.judge, self.csv, self.summary)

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
        trial["evaluators"][0]["metrics"][-1]["value"] = 0
        self.trial.write_text(json.dumps(trial))
        with self.assertRaisesRegex(ValueError, "judge_published"):
            self.verify()
        self.assertTrue((self.artifact / "session/curiocity/trial.json").is_file())

    def test_stale_summary(self):
        self.summary.write_text("previous attempt")
        with self.assertRaisesRegex(ValueError, "summary"):
            self.verify()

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
