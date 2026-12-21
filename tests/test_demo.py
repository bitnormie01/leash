"""Exercise the judge entry point as a caller, without credentials or a ledger."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "demo.sh"
OUTCOMES = (
    "LOCAL_SOROBAN allowed A 6 | payer balance -6 | merchant balance +6",
    "LOCAL_SOROBAN denied unknown | unchanged",
    "LOCAL_SOROBAN denied A 1: MerchantCap | unchanged",
    "LOCAL_SOROBAN denied B 5: SpendingLimitExceeded | unchanged",
)


def run_demo(cwd, *, path=None):
    # Pass build/cache configuration, not arbitrary operator credentials.
    keep = (
        "PATH", "HOME", "TMPDIR", "CARGO_HOME", "RUSTUP_HOME", "CARGO_TARGET_DIR",
        "CARGO_BUILD_JOBS", "CARGO_INCREMENTAL", "CARGO_PROFILE_TEST_DEBUG",
        "CARGO_PROFILE_DEV_DEBUG", "PYTHONDONTWRITEBYTECODE",
    )
    env = {key: os.environ[key] for key in keep if key in os.environ}
    if path is not None:
        env["PATH"] = path
    return subprocess.run(["sh", str(SCRIPT)], cwd=cwd, env=env,
                          text=True, capture_output=True)


class TestDemo(unittest.TestCase):
    def test_keyless_demo_from_outside_checkout(self):
        with tempfile.TemporaryDirectory() as elsewhere:
            result = run_demo(elsewhere)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        lines = result.stdout.splitlines()
        for verdict in OUTCOMES:
            self.assertEqual(lines.count(verdict), 1, result.stdout)
        self.assertTrue(lines[-1].startswith("OFFLINE_FIXTURE x402"), lines[-1:])
        self.assertNotIn("HOSTED_SETTLED", result.stdout)
        self.assertNotIn("TESTNET_PROVEN", result.stdout)

    def test_child_failure_never_announces_a_successful_fixture(self):
        with tempfile.TemporaryDirectory() as elsewhere:
            # Fail the last gate, after the actual contract and JS tests ran.
            shim = Path(elsewhere) / "python3"
            shim.write_text("#!/bin/sh\necho 'proof gate failed in test' >&2\nexit 73\n")
            shim.chmod(0o755)
            result = run_demo(elsewhere, path=elsewhere + os.pathsep + os.environ["PATH"])
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("proof gate failed in test", result.stderr)
        self.assertNotIn("OFFLINE_FIXTURE", result.stdout)
