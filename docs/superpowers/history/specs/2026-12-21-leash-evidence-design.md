# Evidence levels and operator gates

Part of the [approved Leash system design](2026-12-21-leash-design.md).

## Choice

Local host execution, a direct successful token transfer and actual hosted x402 settlement are different outcomes. Structural JSON validation does not establish provenance. Operator independently queries the same finalized Testnet transaction and reconciles the actual currency/from/to/amount and HTTP/facilitator records.

## Acceptance

Separate deploy, direct-transfer/refusal, and hosted-settlement operator gates; public facts only. Signer, key handling and fund flows stay outside workers. A simulation refusal is labelled as simulation; a ledger refusal requires the actual admitted failed tx, policy diagnostic and unchanged state.

## Boundary

Operator writes public, schema-checked evidence after a scoped confirmation. Unavailable results remain parked and cannot block keyless work.

Reviewed by the campaign lead against the system specification and contract fields 2–6, 12 and 14. Design acceptance only; no runtime claim.
