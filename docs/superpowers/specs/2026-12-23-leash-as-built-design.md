# Leash — as-built retrospective design
Date: 2026-12-23. Reviewed source: 4faba11d30bad3c82fa1fdb092fc9f2327730698. **Not an approved implementation spec. Dispatch BLOCKED by historical Idea Forge loss.**
The [historical spec and plans](../history/README.md) remain immutable and are not executable.

## Design and constraints
Historical rolling-window MerchantPolicy and offline HTTP fixture were substantially replaced by a cumulative expiring budget, per-payee caps, zero-extra-event policy, passkey owner, agent MCP tool, public unmodified facilitator, merchant shop and owner console. Current paths contracts/leash-policy, src/{chain,agent,mcp,merchant,passkey,verify}.js, web/app.js and evidence/testnet.json. Earlier contracts/merchant-policy and payments paths do not describe release; no stale dispatch.
Stack: Rust/Soroban, OpenZeppelin smart accounts and verifiers, Node ≥22.12, Stellar JS SDK 17.4.0, @x402 core/stellar 2.34.0, MCP SDK 1.32.3, esbuild. Current run: npm ci --ignore-scripts; npm test; npm run verify (keyless). npm run demo fresh Testnet operation only after authorization.
Limitations: Testnet unaudited, no users, demo shop sells placeholder strings, agent can spend full approved budget, hardware passkey untested, demo keys not suitable for production.
npm run verify (keyless/public read-only) exit 0: policy WASM prefix 033acf7f7ea0 matched, 3 successful purchases, 3 failed receipts with matching payee/amount and actual policy-specific errors; revoke successful ledger 6390763 and policy no longer holds leash. Public account balance 5 USDC. No transaction sent by this review.
Public Pages workflow succeeded at reviewed base: https://github.com/bitnormie01/leash/actions/runs/51187952038. No new deployment was attempted. Historical plans retained intact, not rewritten to claim earlier approval. Current code changes need a reviewed delta design and updated implementation plan if future execution is authorized.


## Verification-only scope
Perform only supported read-only/keyless checks on the already-built release. No product source modification, wallet credentials, fresh transaction, deployment, publication or submission. No plan replay. Existing Rust CI is evidence on the exact reviewed base, not a new local Rust run.
## Acceptance
The verification tasks are pending in the current manifest. A subsequent reviewer must independently approve a qualifying idea and delta design before any new implementation or gated work. Record test output and specific failures, never synthesize prior approval.
