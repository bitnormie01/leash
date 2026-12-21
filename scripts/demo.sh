#!/bin/sh
# Local only. There is no signer, facilitator endpoint or live-mode switch here.
set -eu
if [ "$#" -ne 0 ]; then
    echo 'Usage: sh scripts/demo.sh (offline demo; takes no arguments)' >&2
    exit 2
fi
CDPATH= cd "$(dirname "$0")/.."

fail() { printf '%s\n' "$1" >&2; exit 1; }
command -v cargo >/dev/null 2>&1 || fail 'Install the Rust toolchain (tested with Rust 1.100.1 and Cargo).'
command -v node >/dev/null 2>&1 || fail 'Install Node.js 22.12 or newer, then run npm ci --ignore-scripts.'
command -v python3 >/dev/null 2>&1 || fail 'Install Python 3.11 or newer to run the proof validator tests.'
# unittest discover returns success when its input is absent.
[ -s tests/test_proof.py ] || fail 'Missing proof tests. Restore tests/test_proof.py from this checkout.'

cargo test --offline --locked -p merchant-policy --test composed -- --nocapture ||
    fail 'Local Soroban tests failed. For missing crates, prepare the Cargo cache with cargo fetch --locked before running offline.'
node --test payments/exact.test.mjs payments/stellar-bridge.test.mjs ||
    fail 'Offline x402 tests failed. For missing packages, install the locked dependencies with npm ci --ignore-scripts before running offline.'
python3 -m unittest discover -s tests -p test_proof.py ||
    fail 'Proof validator tests failed. Check the diagnostics above; Python 3.11+ and the complete checkout are required.'

printf '%s\n' 'OFFLINE_FIXTURE x402 handshake only; no hosted or Testnet payment was made.'
