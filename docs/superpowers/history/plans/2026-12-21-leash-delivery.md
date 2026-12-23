# Delivery Implementation Plan

**Goal:** Honest, reproducible judge and operator path.
**Architecture:** One command runs the offline demonstration. The README and offline instructions never depend on a successful hosted settlement.
**Tech Stack:** POSIX shell, Python 3.11+, Cargo and Node as pinned upstream
**Source spec:** docs/superpowers/specs/2026-12-21-leash-delivery-design.md

For agentic workers: execute one scoped task via the assigned executor. Every green command is rerun by the lead; only the lead commits. A gated task stays pending if necessary access, authorization or objective evidence is missing. Product tests described below have not run during architecture.

---

### Task 11: Create the keyless one-command judge demo

**Files:**
- Create: `scripts/demo.sh`
- Test: `tests/test_demo.py`

**Depends on:** Task 3, Task 5, Task 6, Task 7
**Effort:** medium
**Model tier:** standard
**Provides:** `sh scripts/demo.sh (keyless local demonstration)`
**Requires:** `local_demo_cases() -> four named Soroban host outcomes`, `payResource(url, expected, deps) -> Promise<Response>`, `validate_record(record: dict, kind: str) -> None`, `wireAccountBridge(config, localSigner, signFn) -> object`

- [ ] **Step 1: Write the failing test**
Under preinstalled locked dependencies and no credentials, test that the demo exits 0, emits the four actual LOCAL_SOROBAN outcomes and marks x402 exchange OFFLINE_FIXTURE. It must never traverse a live mode. Fail if child process fails or output says hosted/proven without receipts.

```text
r=subprocess.run(["sh","scripts/demo.sh"],text=True,capture_output=True,check=True)
for word in ("LOCAL_SOROBAN allowed","LOCAL_SOROBAN denied unknown","MerchantCap","SpendingLimitExceeded","OFFLINE_FIXTURE"):
    self.assertIn(word,r.stdout)
self.assertNotIn("HOSTED_SETTLED",r.stdout)
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 -m unittest discover -s tests -p test_demo.py`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Run exactly the contract and offchain test gates under offline/locked mode. The local repo already contains a historical build system; do not include it or start any organizer/link/upload automation. Missing dependencies fail clearly with setup instructions, not mock success.

Use exactly these upstream contracts: `local_demo_cases() -> four named Soroban host outcomes`, `payResource(url, expected, deps) -> Promise<Response>`, `validate_record(record: dict, kind: str) -> None`, `wireAccountBridge(config, localSigner, signFn) -> object`.

```text
#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
cargo test --offline --locked -p merchant-policy --test composed -- --nocapture
node --test payments/exact.test.mjs payments/stellar-bridge.test.mjs
python3 -m unittest discover -s tests -p test_proof.py
printf '%s\n' 'OFFLINE_FIXTURE x402 handshake only; no hosted or Testnet payment was made.'
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 -m unittest discover -s tests -p test_demo.py && sh scripts/demo.sh && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: make the local judge demonstration a single keyless command`

### Task 12: Publish the judge-path README in the working tree

**Files:**
- Modify: `README.md`

**Depends on:** Task 11
**Effort:** medium
**Model tier:** standard
**Provides:** None
**Requires:** `sh scripts/demo.sh (keyless local demonstration)`

- [ ] **Step 1: Write the failing test**
Read baseline README, run the heading gate against it and confirm FAIL. Preserve its accurate one-line intent while correcting its unsupported current-tense settlement claim. This task changes no published visibility or external settings.

```text
python3 -c 'from pathlib import Path; ls=Path("README.md").read_text(encoding="utf-8").splitlines(); want=["# Leash","## Demo","## What it does","## Quickstart","## Built at Stellar Hacks: Full Orbit","## Contract addresses","## How it works","## Security notes","## Build & test","## Deploy","## How to run","## Roadmap","## License"]; actual=[s for i,s in enumerate(ls) if s.startswith(("# ","## ")) and sum(x.startswith(chr(96)*3) for x in ls[:i])%2==0]; assert ls[0]=="<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->" and actual==want; print("PASS")'
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 -c 'from pathlib import Path; ls=Path("README.md").read_text(encoding="utf-8").splitlines(); want=["# Leash","## Demo","## What it does","## Quickstart","## Built at Stellar Hacks: Full Orbit","## Contract addresses","## How it works","## Security notes","## Build & test","## Deploy","## How to run","## Roadmap","## License"]; actual=[s for i,s in enumerate(ls) if s.startswith(("# ","## ")) and sum(x.startswith(chr(96)*3) for x in ls[:i])%2==0]; assert ls[0]=="<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->" and actual==want; print("PASS")'`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Schema R2-contract-protocol v1 + event-overlay. First line must equal the stamp. Resolve every heading below in order (literal strings; ## How to run is the event overlay). Include intended users, actual evidence only, minimal setup and one command, versions, optional operator-only env names/no values, what the event-period team actually built, limits, private/unconfirmed deployment status, and no audit/settlement claims. Link LICENSE only when it exists and covers product code. The embedded kit's license is not project licensing; if no product grant, explicitly note not yet licensed, ask owner at public-release gate. No fabricated contributor identity or proof; no invented license. Mark immediately missing output once with TBD-post-build:demo-video-url, TBD-post-build:testnet-contract-ids and TBD-post-build:verified-testnet-receipts. Give direct vs hosted status explicitly; only describe an admitted ledger failure as on-chain. Include the 32-active-debits-per-merchant limit and separate HistoryFull outcome. No secrets or gate records needed for offline mode. Validate any example public receipt with tools/proof.py; never show a synthetic example as live. Patch claims and links only after concierge review.

Use exactly these upstream contracts: `sh scripts/demo.sh (keyless local demonstration)`.

```text
<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->
# Leash
## Demo
## What it does
## Quickstart
## Built at Stellar Hacks: Full Orbit
## Contract addresses
## How it works
## Security notes
## Build & test
## Deploy
## How to run
## Roadmap
## License
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 -c 'from pathlib import Path; ls=Path("README.md").read_text(encoding="utf-8").splitlines(); want=["# Leash","## Demo","## What it does","## Quickstart","## Built at Stellar Hacks: Full Orbit","## Contract addresses","## How it works","## Security notes","## Build & test","## Deploy","## How to run","## Roadmap","## License"]; actual=[s for i,s in enumerate(ls) if s.startswith(("# ","## ")) and sum(x.startswith(chr(96)*3) for x in ls[:i])%2==0]; assert ls[0]=="<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->" and actual==want; print("PASS")'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `docs: give judges a repeatable and honestly labelled Leash demo`
