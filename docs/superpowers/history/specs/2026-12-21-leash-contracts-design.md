# Restricted Soroban account rules

Part of the [approved Leash system design](2026-12-21-leash-design.md).

## Choice

The product is the actual account rule. The stock daily budget and a separate merchant meter must authorize the same direct SAC operation. The merchant scope is (account,rule,merchant); only the owner manages rules. Positive and refused outcomes must include unchanged balances/counters when appropriate. No custom daily algorithm or agent policy-management authority.

## Acceptance

Native SAC, OZ account and both deployed policies agree at amount equality, cutoff ledger, active history capacity, unknown merchant, separate merchants, accounts and rule IDs. Missing state fails closed. Include a deployable WASM and locked native/target build; tests of a pure helper alone do not pass.

## Release-build evidence

Keep the native tests and commit Cargo.lock. Build the cdylib with the official Stellar CLI 30.0.1: `stellar contract build --locked --package merchant-policy --profile release --out-dir DIR` on a compatible Rust toolchain with `wasm32v1-none` installed. Do not build the release WASM with bare Cargo: SDK 28 requires the build system to process the contract specification. No emulated build signal, compiler bypass or tool substitution. Keep release overflow checks and the exact dependency pins; freeze the dependency cache during gate execution.

Task 1 is arithmetic only: require a newly emitted, nonempty WASM, its decoded CLI/SDK metadata (including the V2 model), a decoded protocol version, and the artifact digest. It need not expose policy methods. At Task 2 also require the decoded spec functions and callable WASM exports to agree exactly on install, enforce, uninstall and snapshot. Neither artifact gate is a chain execution, a spending verdict or Testnet evidence.

## Boundary

Contracts supply the local judge outcomes and deployable merchant-policy WASM. Actual cloud build and Testnet verification remain outstanding.

Reviewed by the campaign lead against the system specification and contract fields 2–6, 12 and 14. Design acceptance only; no runtime claim.
