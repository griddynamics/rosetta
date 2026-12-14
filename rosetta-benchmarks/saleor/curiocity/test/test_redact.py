"""The CI redaction filter removes the Bifrost key, host name and base URL from every output path."""
import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "ci/redact.py"
spec = importlib.util.spec_from_file_location("redact", SCRIPT)
redact = importlib.util.module_from_spec(spec)
spec.loader.exec_module(redact)

KEY = "bf-KEY-0123456789abcdefghijklmnopqrstuvwxyz"
HOST = "gateway-7.internal.example.test"
URL = f"https://{HOST}/anthropic"
ENV = {
    "BIFROST_API_KEY": KEY,
    "ANTHROPIC_API_KEY": KEY,
    "BIFROST_HOST_NAME": HOST,
    "CURIOCITY_CLAUDE_BASE_URL": URL,
    "ANTHROPIC_BASE_URL": URL,
}
LEAKS = (KEY, KEY[-20:], HOST, URL)


def run(args, stdin="", env=None):
    environment = {k: v for k, v in os.environ.items() if k not in ENV}
    environment.update(ENV if env is None else env)
    return subprocess.run([sys.executable, "-I", str(SCRIPT), *args], input=stdin, capture_output=True, text=True,
                          env=environment, check=False)


class Redact(unittest.TestCase):
    def assertClean(self, text):
        for leak in LEAKS:
            self.assertNotIn(leak, text)

    def test_every_form_of_the_secrets_is_replaced(self):
        text = (f"key {KEY}\ntail {KEY[-20:]}\nhost {HOST}\nurl {URL}\n"
                f"error connect ENOTFOUND {HOST}:443\njson https:\\/\\/{HOST}\\/anthropic\n")
        out = redact.redact(text, redact.secrets(ENV))
        self.assertClean(out)
        self.assertIn("***", out)

    def test_the_trial_step_has_only_the_key_and_the_urls_and_still_hides_the_host(self):
        trial_env = {"ANTHROPIC_API_KEY": KEY, "ANTHROPIC_BASE_URL": URL, "CURIOCITY_CLAUDE_BASE_URL": URL}
        done = run(["--stream"], f"ENOTFOUND {HOST}\nkey tail {KEY[-20:]}\n{URL}\n",
                   env={**{name: "" for name in ENV}, **trial_env})
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertClean(done.stdout)

    def test_credential_shaped_text_is_replaced_without_any_secret_in_the_environment(self):
        text = "sk-ant-abcdefghijklmnop1 ghp_abcdefghijklmnopqrstuvwx Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123"
        out = redact.redact(text, redact.secrets({}))
        self.assertNotIn("abcdefghijklmnop", out)
        self.assertNotIn("Bearer abc", out)

    def test_short_or_missing_values_are_not_replaced(self):
        self.assertEqual(redact.secrets({"BIFROST_HOST_NAME": "a.b", "BIFROST_API_KEY": ""}), [])
        self.assertEqual(redact.redact("plain text", []), "plain text")

    def test_stream_redacts_before_the_tee_file_and_adds_times(self):
        with tempfile.TemporaryDirectory() as temp:
            log = Path(temp) / "engine.log"
            done = run(["--stream", "--tee", str(log), "--timestamp"], f"start\nfailed {URL} with {KEY}\n")
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertClean(done.stdout)
            self.assertClean(log.read_text())
            self.assertRegex(done.stdout.splitlines()[0], r"^\d\d:\d\d:\d\d start$")
            self.assertEqual(log.read_text().splitlines()[0], "start")

    def test_annotation_is_redacted_cleaned_and_encoded(self):
        done = run(["--annotation", "Agent screen"], f"\x1b[1mUse this key?\x1b[0m {KEY[-20:]}\n100% {HOST}\n")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertClean(done.stdout)
        self.assertTrue(done.stdout.startswith("::notice title=Agent screen::Use this key?"))
        self.assertIn("100%25 ***", done.stdout)
        self.assertEqual(done.stdout.count("\n"), 1)

    def test_files_are_rewritten_or_removed_and_untouched_files_stay(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "raw/sub").mkdir(parents=True)
            (root / "raw/screen.log").write_text(f"api {KEY[-20:]} at {URL}\n")
            (root / "raw/sub/trial.json").write_text('{"url": "https:\\/\\/%s\\/x"}' % HOST)
            (root / "raw/clean.txt").write_text("nothing here\n")
            (root / "raw/blob.bin").write_bytes(b"\xff\xfe" + KEY.encode())
            (root / "raw/other.bin").write_bytes(b"\xff\xfe harmless")
            done = run(["--files", str(root / "raw")])
            self.assertEqual(done.returncode, 0, done.stderr)
            for path in (root / "raw").rglob("*"):
                if path.is_file():
                    self.assertClean(path.read_bytes().decode("latin-1"))
            self.assertFalse((root / "raw/blob.bin").exists())
            self.assertTrue((root / "raw/other.bin").exists())
            self.assertEqual((root / "raw/clean.txt").read_text(), "nothing here\n")
            self.assertNotIn(HOST, done.stdout)

    def test_unknown_arguments_fail(self):
        self.assertNotEqual(run(["--nope"]).returncode, 0)
        self.assertNotEqual(run([]).returncode, 0)


if __name__ == "__main__":
    unittest.main()
