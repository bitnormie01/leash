# Gate ledger — Leash
Public-safe retrospective derivative, 2026-12-23. Original private ledger/account/consent material not published. No new deployment, signing, payment or submission. Historical evidence does not authorize a repeat.
| Gate | Tier and reason | Pass | Tool plan | Human moment | Risk | Status |
|---|---|---|---|---|---|---|
| evidence:8 — Gate disposable account deployment and verify the live rule | A: consented Testnet-only gate, not approved in this review | closing | historical manifest command only; stale plan not dispatched | separate explicit approval | Testnet, no secret access | blocked for fresh execution |
| evidence:9 — Record direct transfer and two independent policy refusal outcomes | A: consented Testnet-only gate, not approved in this review | preflight | historical manifest command only; stale plan not dispatched | separate explicit approval | Testnet, no secret access | blocked for fresh execution |
| evidence:10 — Prove the hosted x402 result independently | A: consented Testnet-only gate, not approved in this review | preflight | historical manifest command only; stale plan not dispatched | separate explicit approval | Testnet, no secret access | blocked for fresh execution |
| Testnet burner/funding/secret | C | preflight | Testnet-only setup if separately approved | user approval | no credentials touched here | blocked for fresh operation |
| Current build verification | A read-only/keyless | closing | local tests/typecheck/build | none | local | done: supported checks below |
| Historical chain operation evidence | A read-only | closing | public Horizon/RPC and recorded source | none | no new send | done: evidence-only checks below |
| Existing Pages deployment | A read-only | closing | current base workflow check | none | no changes | done: historical workflow https://github.com/bitnormie01/leash/actions/runs/51187952038 |
| Recorded demo | A read-only | closing | ffprobe metadata and captions | separate review before new production/upload | no upload | existing artifact inspected; blocked for new production |
| Submission | C identity | closing | public-safe draft only | owner verifies eligibility, entry allowance, identity, consent | no submission | blocked/unverified |
## Evidence checks
- Current head: 4faba11d30bad3c82fa1fdb092fc9f2327730698.
- npm ci --ignore-scripts with workspace-local cache; npm test: 8 tests PASS; npm run build PASS and static output unchanged. Node 24.24.0/npm 11.21.3. No local Rust/Stellar CLI.
- Exact-base CI completed successfully: https://github.com/bitnormie01/leash/actions/runs/51187951936.
- npm run verify (keyless/public read-only) exit 0: policy WASM prefix 033acf7f7ea0 matched, 3 successful purchases, 3 failed receipts with matching payee/amount and actual policy-specific errors; revoke successful ledger 6390763 and policy no longer holds leash. Public account balance 5 USDC. No transaction sent by this review.
- Existing artifact media/leash-demo.mp4: 159.8 s, 1280×720 at 10 fps, H.264/AAC.
- Historical idea comparison **NOT PASS**; not a whole-pipeline green.

Current existing media sample check: 12-second sampled frames show allowance setup, shop purchases/refusals, hostile ledger failures, revoke, public receipt check and explicit Testnet limitations. Audio integrated -25.3 LUFS, true peak -7.5 dBFS; released 720p/10 fps below current kit default 1080p/30 fps. Not full QC; audio below kit target, no new upload.
