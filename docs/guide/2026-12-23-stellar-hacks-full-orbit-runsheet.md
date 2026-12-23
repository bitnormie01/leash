# Restoration runsheet — Leash
2026-12-23. Repo https://github.com/bitnormie01/leash; event [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail). Reviewed current public source 4faba11d30bad3c82fa1fdb092fc9f2327730698; archived provenance c29ef17c3948935fb03a7f15e72dbe0c4d185fa2; architecture: archived pre-pruning original project tree. Exact restoration kit SHA-256 078fe5210408eec74dc3e538accedeb1aca71a431106fc46a57fb4318461ddb8.
**Retrospective restoration, NOT historical approval or fresh pipeline completion.**

## Step status
| Stage | State | Evidence |
|---|---|---|
| 0a resources | dated historical recovery | [Resource pack](../resources/2026-12-16-stellar-hacks-full-orbit/INDEX.md); no fresh accounts/portal |
| 0 Idea Forge | **BLOCKED — historical comparative loss** | [Original recovered brief](../idea-forge/history/2026-12-17-leash-brief.md) states lose (Working product tie, Innovation loss, Market fit tie, Code quality tie); no approved baton under current kit |
| 1 Architect | historical artifact recovery, not new approval | [Historical manifest](../superpowers/history/manifest.json), original specs/plans preserved under history; [current verification-only manifest](../superpowers/manifest.json) is pending and explicitly blocked from dispatch |
| 2 Build | supported current verification passed | npm ci --ignore-scripts with workspace-local cache; npm test: 8 tests PASS; npm run build PASS and static output unchanged. Node 24.24.0/npm 11.21.3. No local Rust/Stellar CLI. Exact current-base CI success: https://github.com/bitnormie01/leash/actions/runs/51187951936 |
| 2.5 Demo | public media present; earlier script not current approval | [video](../../media/leash-demo.mp4) · [captions](../../media/leash-demo.srt), 159.8 s, 1280×720 at 10 fps, H.264/AAC; no new recording |
| 3 Gates | evidence-only; submission blocked | [Ledger](../gates/2026-12-21-gate-ledger.md), [draft](../gates/submission-draft.md) |
| Tollgate | live session limitations | [report](../tollgate/2026-12-17-tollgate.md) |

## Current as-built architecture and remaining repair
Historical rolling-window MerchantPolicy and offline HTTP fixture were substantially replaced by a cumulative expiring budget, per-payee caps, zero-extra-event policy, passkey owner, agent MCP tool, public unmodified facilitator, merchant shop and owner console. Current paths contracts/leash-policy, src/{chain,agent,mcp,merchant,passkey,verify}.js, web/app.js and evidence/testnet.json. Earlier contracts/merchant-policy and payments paths do not describe release; no stale dispatch.
Stack: Rust/Soroban, OpenZeppelin smart accounts and verifiers, Node ≥22.12, Stellar JS SDK 17.4.0, @x402 core/stellar 2.34.0, MCP SDK 1.32.3, esbuild. Current run: npm ci --ignore-scripts; npm test; npm run verify (keyless). npm run demo fresh Testnet operation only after authorization.
Limitations: Testnet unaudited, no users, demo shop sells placeholder strings, agent can spend full approved budget, hardware passkey untested, demo keys not suitable for production.
npm run verify (keyless/public read-only) exit 0: policy WASM prefix 033acf7f7ea0 matched, 3 successful purchases, 3 failed receipts with matching payee/amount and actual policy-specific errors; revoke successful ledger 6390763 and policy no longer holds leash. Public account balance 5 USDC. No transaction sent by this review.
Public Pages workflow succeeded at reviewed base: https://github.com/bitnormie01/leash/actions/runs/51187952038. No new deployment was attempted. Historical plans retained intact, not rewritten to claim earlier approval. Current code changes need a reviewed delta design and updated implementation plan if future execution is authorized.

## Current comparative reassessment
OpenZeppelin stock spending limit and Smart Account Kit, prior allowance examples REAPP/Nido, alternate projects named in README. Current release establishes concrete hosted x402 compatibility without facilitator patch: policy emits no extra event, compared with stock spending limit emitting events that the facilitator rejects (public issues #3352, #4788); three payments and three on-chain refusals verified. This is an actual edge on working integration, but current fresh independent scoring of other axes and market fit not available.
Evidence-based updated working-product/code-quality check is grounded in current tests and chain evidence above. It does not establish no clear losses on all axes; no independent blind comparative pass or complete framing/pressure-test is available. Historical Step 0 remains **NOT PASS**. Do not promote this review as a new Idea Forge approval.

## Restored source provenance
SHA-256 covers original bytes before any public-safe derivative; exact originals unchanged. Raw private process ledger/campaign, candidate shortlist, private account identity and raw event captures are excluded.
| Artifact | Source SHA-256 | Treatment |
|---|---|---|
| docs/superpowers/history/specs/2026-12-21-leash-contracts-design.md | 61f288688841423fdf2835489e97076ed1e135b2e5486ffc5052e6ac8fbdc4ab | exact historical |
| docs/superpowers/history/specs/2026-12-21-leash-delivery-design.md | 9bbfcff2a4164536c0e7c6bb32751ed679b04eefb50349d660088e549caa1a6e | exact historical |
| docs/superpowers/history/specs/2026-12-21-leash-design.md | 7a121e4e1a5de1378713d0676adac278b33cf5204acf199834845fdb0d6266e0 | exact historical |
| docs/superpowers/history/specs/2026-12-21-leash-evidence-design.md | ff188a3bc6de248d3e5c44d269d5461d8a16ae3bf46f999b22f999e087b15e7b | exact historical |
| docs/superpowers/history/specs/2026-12-21-leash-payments-design.md | 4be7bb632ca679d37618ecb8ce7121113819bcd4952ca8cbd8216b3af5bb4f0d | exact historical |
| docs/superpowers/history/plans/2026-12-21-leash-contracts.md | 34c2a969f8700e3166463d5e6a1ae4d6a5dcd4349ef57e15d5ebdc355e761ab0 | exact historical |
| docs/superpowers/history/plans/2026-12-21-leash-delivery.md | fa13cd57c5c8d873fe52a7ac6ac106c4f486c7029fd5c245e512b230cad4d97f | exact historical |
| docs/superpowers/history/plans/2026-12-21-leash-evidence.md | 6a26998275d61e5ae8f8ec7efe3e171514b980836f3700edbdc7dadb2814755a | exact historical |
| docs/superpowers/history/plans/2026-12-21-leash-payments.md | fd16c368610cc35897adc1acfeadb5ec6a34202a739677593c04ed38c9276262 | exact historical |
| docs/superpowers/history/manifest.json | d6a40e0a8ba22d3908aa2e0d55803c09d49319d8ec5096044ccbe92159538c67 | exact historical |
| docs/superpowers/history/validate.py | bd1e796e97bfed6c849394b26de118f936b165a0566f7b84df47440a8ff9727a | exact historical |
| docs/idea-forge/history/2026-12-17-leash-brief.md | 284b2932fa629cc04f6cb0d09522039c15148544947bd1c10b4336ba7dfeb3ef | public-safe derivative; warning and scope redaction |
| docs/demo/2026-12-21-demo-script.md | cb822bfa6296718803c413c685c11ffff9ca7fed1c6ef79688c407b1dd7aaa9c | public-safe historical script; not current recording |
The submission draft, gate ledger and tollgate were rebuilt as current public-safe derivatives; resource summaries from the original dated public facts. No product code touched.

## Remaining gates
New independent qualifying selection/framing under the kit and approved current delta spec/plan before any execution; exact compiler/toolchain checks where absent; review live deploy/wallet scope before new operations; review current video independently before any re-upload; entrant identity, rules, eligibility, entry allowance and explicit authorization before submission. No retrospective fabrication.

## Current released media recheck (not a full QC approval)
12-second sampled frames show allowance setup, shop purchases/refusals, hostile ledger failures, revoke, public receipt check and explicit Testnet limitations. Audio integrated -25.3 LUFS, true peak -7.5 dBFS; released 720p/10 fps below current kit default 1080p/30 fps. The current kit's nominal finish target is −14 LUFS, therefore current audio level misses target. Captions are separate committed SRT; a sampling/contact-sheet check is not a full synchronized, all-frame secrecy/click/legibility or scene-by-scene QC audit, and no new video or normalization was made. Before treating Step 2.5 as complete, perform a separately authorized current-stage QC and audio finish/review with the approved evidence.
Original 12-task validator passed graph, fields, routing, signatures and offline path before archiving; current 2-task verification-only manifest validated, 0 structural findings.
