# Evidence Implementation Plan

**Goal:** Independent acceptance and gated network proof.
**Architecture:** Validate sanitized evidence without ever executing a transaction in a worker. Separate structural checks, manual RPC verification and live operator steps.
**Tech Stack:** Python 3.11+ standard library; documented Stellar RPC; Stellar CLI 30.0.1 subject to preflight
**Source spec:** docs/superpowers/specs/2026-12-21-leash-evidence-design.md

For agentic workers: execute one scoped task via the assigned executor. Every green command is rerun by the lead; only the lead commits. A gated task stays pending if necessary access, authorization or objective evidence is missing. Product tests described below have not run during architecture.

---

### Task 6: Validate public receipt evidence without signing or network access

**Files:**
- Create: `tools/proof.py`
- Test: `tests/test_proof.py`

**Effort:** high
**Model tier:** top
**Provides:** `validate_record(record: dict, kind: str) -> None`
**Requires:** None

- [ ] **Step 1: Write the failing test**
Write stdlib unittest cases for separate deploy, direct, hosted and refusal public schemas. A synthetic fixture can check parsing only; a local JSON file is not independent verification. Fixture data must be deterministic, synthetic, explicitly annotated and impossible to mistake for a live receipt in a release.

```text
for changed in ("network","token","payer","payTo","amount","tx","ledger","outcome"):
    with self.subTest(changed=changed):
        r=self.hosted(); del r["rpc"][changed]
        with self.assertRaises(ValueError): validate_record(r,"hosted")
r=self.hosted(); r["settle"]["tx"]="f"*64
with self.assertRaises(ValueError): validate_record(r,"hosted")
r=self.hosted(); r["kind"]="direct"
with self.assertRaises(ValueError): validate_record(r,"hosted")
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 -m unittest discover -s tests -p test_proof.py`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Use closed per-kind key allowlists. Reject unknown nested keys (including raw envelopes, signatures, headers and secret fields); reject non-Testnet, noncanonical integer amounts, unvalidated addresses, nonhex hashes, missing reviewed-at date and unrecognized status. Use standard library base32 decoding plus StrKey checksum validation or the official Stellar backend already pinned; never use secret keys. Compare all independently observed ledger/receipt fields to requirements. Gate CLI for subsequent operator records via python3 tools/proof.py --kind deploy|direct|hosted|refusal PATH; print a structural verdict only. Output “STRUCTURE OK; inspect independent RPC sources” rather than calling a synthetic record verified. No network code or signer in this tool.

```text
deploy: network, payer C, official token, global/merchant policy IDs, account Wasm hash, rule ID and signer scopes; deployment tx, independent ledger and observation time
direct: quote {network,token,payer,payTo,amount}, rpc {network,token,payer,payTo,amount,tx,ledger,outcome:SUCCESS}, independent source + reviewedAt
hosted: direct shape plus resource URL, named facilitator, prepayment status 402, verify valid=true, settle.success=true, settle.tx=rpc.tx, paid resource 2xx
refusal: purpose unknownMerchant|globalBudget, failing policy/code, unchanged before/after balances and cumulative meters; observation simulation or ledger
ledger refusal additionally requires independently observed admitted FAILED tx plus matching policy diagnostic, ledger and source; simulation cannot satisfy ledger mode
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 -m unittest discover -s tests -p test_proof.py && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: reject incomplete or mislabeled payment evidence`

### Task 8: Gate disposable account deployment and verify the live rule

**Files:**
- Create: `evidence/testnet/deployment.json`

**Depends on:** Task 3, Task 6
**Effort:** high
**Model tier:** top
**Provides:** `evidence/testnet/deployment.json (public testnet deployment and rule receipt)`
**Requires:** `local_demo_cases() -> four named Soroban host outcomes`, `validate_record(record: dict, kind: str) -> None`

- [ ] **Step 1: Write the failing test**
Operator-only. The initial evidence gate must fail on absent record. Do not place secret values in the command, repo or transcript. First confirm exact network, identity and the $0 faucet-only permit, real installed CLI, credentials isolated from workers and outputs. If blocked, park; never create a dummy receipt.

```text
python3 tools/proof.py --kind deploy evidence/testnet/deployment.json
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 tools/proof.py --kind deploy evidence/testnet/deployment.json`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
The concierge obtains disposable Testnet-only roles and test assets using separate ledger rows for burner/wallet, faucet, and any free account/API key. Check repository ignores and private storage before any key exists. Deploy the tested merchant-policy WASM, use verified official v0.8.0 smart-account/stock policy builds and account-scoped owner and agent rules as specified. Query independent Testnet RPC after finalization; record only actual code hash/IDs, distinct public signer/rule data, network, finalized tx, ledger and retrieval time. Inspect rule count and assigned policies; ensure no alternate agent rule. Reject any hosted provider requiring price, real funds, mainnet, KYC or a private repo upload. No release or visibility changes.

Use exactly these upstream contracts: `local_demo_cases() -> four named Soroban host outcomes`, `validate_record(record: dict, kind: str) -> None`.

```text
Minimum documentary comparison:
network = stellar:testnet AND successful finalized deployment
on-chain accountWasmHash = intended v0.8.0 hash
agent has exactly one eligible rule = CallContract(fixed USDC)
attached policies include both actual expected policy IDs; separate owner controls administration
fresh public destinations only; no .env, signed authorization entry or key printed
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 tools/proof.py --kind deploy evidence/testnet/deployment.json && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `docs: record independently checked testnet deployment and rule`

### Task 9: Record direct transfer and two independent policy refusal outcomes

**Files:**
- Create: `evidence/testnet/direct.json`
- Create: `evidence/testnet/unknown-merchant.json`
- Create: `evidence/testnet/global-limit.json`

**Depends on:** Task 6, Task 8
**Effort:** high
**Model tier:** top
**Provides:** `evidence/testnet/direct.json (verified direct transfer, not x402)`
**Requires:** `validate_record(record: dict, kind: str) -> None`, `evidence/testnet/deployment.json (public testnet deployment and rule receipt)`

- [ ] **Step 1: Write the failing test**
Operator only on disposable Testnet. Fail the gate on absent/mismatched data. Get informed gate ledger clearance for transactions/test funds. Capture starting settings and balances; do not claim Token operations that never reach the network.

```text
python3 tools/proof.py --kind direct evidence/testnet/direct.json
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 tools/proof.py --kind direct evidence/testnet/direct.json`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
With config A=6,B=8,global=10, perform ordinary authorized A=6 direct SAC transfer. Verify finalized tx and state independently. Test ordinary unlisted merchant and B=5 denials in fresh known state; save before/after balances and both meters and the exact refusal category. Only after explicit network authorization capture an admitted failed ledger tx where supported. Simulation refusal is a valid record of an incomplete must-have, never a ledger refusal. If direct transfer or refusal observation itself is missing, park rather than fabricating data. All human actions occur out of the executor and no raw XDR is committed.

Use exactly these upstream contracts: `validate_record(record: dict, kind: str) -> None`, `evidence/testnet/deployment.json (public testnet deployment and rule receipt)`.

```text
case direct: payer=C-wallet, payTo=A, amount=60000000 -> matching issuer/token, SUCCESS transfer
case unknownMerchant: amount=10000000, unlisted payee -> named policy error, no balance or meter movement
case globalBudget: payTo=B, amount=50000000 after A=60000000 -> stock global limit, no balance or meter movement
report failed/included vs simulated explicitly for each refusal
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 tools/proof.py --kind direct evidence/testnet/direct.json && python3 tools/proof.py --kind refusal evidence/testnet/unknown-merchant.json && python3 tools/proof.py --kind refusal evidence/testnet/global-limit.json && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `docs: distinguish direct payment and policy refusal evidence`

### Task 10: Prove the hosted x402 result independently

**Files:**
- Create: `evidence/testnet/x402.json`

**Depends on:** Task 6, Task 7, Task 8
**Effort:** xhigh
**Model tier:** top
**Provides:** `evidence/testnet/x402.json (verified C-payer hosted settlement)`
**Requires:** `validate_record(record: dict, kind: str) -> None`, `wireAccountBridge(config, localSigner, signFn) -> object`, `evidence/testnet/deployment.json (public testnet deployment and rule receipt)`

- [ ] **Step 1: Write the failing test**
Operator-only first live capability probe. After deployment, start a fresh budget allocation or use a different qualifying approved payment inside remaining quota; do not accidentally spend twice trying to obtain evidence. Withhold green if missing any observation.

```text
python3 tools/proof.py --kind hosted evidence/testnet/x402.json
```
- [ ] **Step 2: Run to confirm it fails**
Run: `python3 tools/proof.py --kind hosted evidence/testnet/x402.json`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Read named public facilitator /supported with no private payload. Confirm free Testnet exact v2, route and intended USDC token, who pays fees, current C-wallet code hash and restricted rule, known amount, and merchant. Run protected route on controlled endpoint; obtain 402, authorize the reviewed challenge with the official smart-account helper, observe actual /verify then /settle exactly once INSIDE the merchant's paid-request path, and check its paid response. Do not manually settle and then let middleware settle again. Serialize tasks 9/10 in the concierge, capture starting balances/remaining budget independently; allocate separate disposable states if order would change expected limits. Query independent Stellar RPC for same successful admitted tx, ledger, payer C, token, payee and amount. Store only sanitized facts and observation source. On timeout/query ambiguity, look up receipt first; do not auto-submit again. If incompatible, park this task, log precise failure and branch; no fabricated green and do not make offline README depend on it.

Use exactly these upstream contracts: `validate_record(record: dict, kind: str) -> None`, `wireAccountBridge(config, localSigner, signFn) -> object`, `evidence/testnet/deployment.json (public testnet deployment and rule receipt)`.

```text
quote.network == rpc.network == "stellar:testnet"
verify.isValid == true && settle.success == true
settle.transaction == rpc.transaction && paidHttpStatus >= 200 && paidHttpStatus < 300
offer.(token,payer,payTo,amount) matches successful ledger transfer
no match or no independent source => status unverified (gate stays pending)
```
- [ ] **Step 4: Run to confirm it passes**
Run: `python3 tools/proof.py --kind hosted evidence/testnet/x402.json && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `docs: record a verified smart-account x402 testnet receipt`
