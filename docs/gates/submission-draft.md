# Leash — public-safe submission draft (2026-12-23)
Historical draft recovered from dated original artifact (private provenance retained); this derivative reflects the actual public release at 4faba11d30bad3c82fa1fdb092fc9f2327730698, without personal/account details. Not submitted or approved.
## Project name
Leash
## One-liner
A passkey owner grants an agent an expiring budget and payee caps, enforced by the smart account on Testnet, then revokes it.
## Description / who it is for
Owners of AI agents buying API calls or data via x402. Historical rolling-window MerchantPolicy and offline HTTP fixture were substantially replaced by a cumulative expiring budget, per-payee caps, zero-extra-event policy, passkey owner, agent MCP tool, public unmodified facilitator, merchant shop and owner console. Current paths contracts/leash-policy, src/{chain,agent,mcp,merchant,passkey,verify}.js, web/app.js and evidence/testnet.json. Earlier contracts/merchant-policy and payments paths do not describe release; no stale dispatch.
## Event / track
[Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail); dated single open pool.
## Tech stack
Rust/Soroban, OpenZeppelin smart accounts and verifiers, Node ≥22.12, Stellar JS SDK 17.4.0, @x402 core/stellar 2.34.0, MCP SDK 1.32.3, esbuild.
## Repository and run instructions
[Public repository](https://github.com/bitnormie01/leash) · [README](../../README.md). npm ci --ignore-scripts; npm test; npm run verify (keyless). npm run demo fresh Testnet operation only after authorization.
## Runs on Stellar
Testnet. npm run verify (keyless/public read-only) exit 0: policy WASM prefix 033acf7f7ea0 matched, 3 successful purchases, 3 failed receipts with matching payee/amount and actual policy-specific errors; revoke successful ledger 6390763 and policy no longer holds leash. Public account balance 5 USDC. No transaction sent by this review.
Original receipts and contract IDs are listed in the README. This review did not send any transaction.
## Demo video and app
[Public demo](https://bitnormie01.github.io/leash/) · [Video](../../media/leash-demo.mp4) · [Captions](../../media/leash-demo.srt). Measured 159.8 s, 1280×720 at 10 fps, H.264/AAC.
## Team / entrant / other form fields
BLOCKED/manual owner verification: actual identity, eligibility, entry allowance, form fields and authorization to submit. No portal account accessed.
## Limitations
Testnet unaudited, no users, demo shop sells placeholder strings, agent can spend full approved budget, hardware passkey untested, demo keys not suitable for production. Historical idea comparison lose (Working product tie, Innovation loss, Market fit tie, Code quality tie); NOT PASS.
