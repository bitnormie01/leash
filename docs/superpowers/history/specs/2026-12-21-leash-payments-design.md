# Offer, account signer and resource

Part of the [approved Leash system design](2026-12-21-leash-design.md).

## Choice

Bind a fresh exact:v2 challenge on stellar:testnet to its intended resource, SAC token, recipient, amount and C-wallet. Signing uses the released SDK account helper and validated context ID, not a classic account fallback. The merchant owns the single verify/settle sequence for the paid retry.

## Acceptance

Offline callbacks never use a key. Demonstrate 402 then one authorized retry; named verification and one settlement within that request; reject mismatches and do not duplicate submissions if a result is ambiguous. Test the real bridge with an injected non-signing primitive, frozen dependencies and a typed XDR boundary.

## Boundary

Receipt facts flow to the evidence gate. Offline protocol shape is not live facilitator acceptance.

Reviewed by the campaign lead against the system specification and contract fields 2–6, 12 and 14. Design acceptance only; no runtime claim.
