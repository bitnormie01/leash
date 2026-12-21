<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->
# Leash

Leash is for developers who want an agent to buy a resource without giving it control of the wallet. The owner sets a rolling budget, chooses which merchants the agent may pay, and sets a cap for each. The demo tests those limits locally and exercises the x402 payment request separately.

## Demo

The local account starts with a budget of 10 **token base units**. Merchant A has a cap of 6, B a cap of 8. Read the four `LOCAL_SOROBAN` results in order:

| Agent requests | Result | Why |
| --- | --- | --- |
| Pay A 6 | Allowed | Payer balance falls by 6; A’s rises by 6. |
| Pay an unlisted merchant | Denied | The recipient is not on the list. |
| Pay A 1 more | `MerchantCap` | A has already received its full 6. |
| Pay B 5 | `SpendingLimitExceeded` | B has room, but the agent has only 4 left. |

Every refusal leaves balances and spending counters unchanged. The last line, `OFFLINE_FIXTURE`, labels the separate x402 challenge and paid-retry test. It is not a transaction receipt.

Video: TBD-post-build:demo-video-url

## What it does

The owner’s management rule is separate from the agent’s token-transfer rule. The agent can request a direct transfer from the smart account to an approved merchant; it cannot change its limits or switch tokens.

## Quickstart

From the checkout root, use a POSIX shell, native Rust with Cargo (tested with Rust 1.100.1), Node.js 22.12+ with npm, and Python 3.11+. With network access, prepare the locked dependencies once:

```sh
cargo fetch --locked
npm ci --ignore-scripts
```

Then run the demo offline:

```sh
sh scripts/demo.sh
```

No wallet, credentials, environment variables, faucet or Stellar CLI are needed for the demo.

## Built at Stellar Hacks: Full Orbit

The event build includes the [merchant policy](contracts/merchant-policy/src/policy.rs), [composed account tests](contracts/merchant-policy/tests/composed.rs), [Stellar x402 bridge](payments/stellar-bridge.mjs) and [receipt validator](tools/proof.py). The account and global spending-limit logic come from OpenZeppelin; Leash adds the merchant controls.

## Contract addresses

No verified Testnet contract IDs: TBD-post-build:testnet-contract-ids

## How it works

Both policies must approve the same transfer. The global limit and each merchant cap count debits over the last 17,280 ledgers, not a calendar day: a debit at ledger L expires at L + 17,280, not at midnight. Each rule supports up to 8 merchants and 32 live debits per merchant. Even with money left, a 33rd live debit returns `HistoryFull`; it cannot displace an earlier payment.

The x402 v2 client checks the requested URL, Testnet USDC asset, network, exact amount and recipient before authorizing one paid retry. The fixture uses the released client with an injected signer and facilitator; no hosted service settles it.

## Security notes

The native Soroban host runs the token transfer and released account and spending-limit logic. Test-only in-host delegates stand in for the owner’s and agent’s consent; no personal keys sign. The code has not been audited. Local refusals are not on-chain failures: that label requires an admitted, failed ledger transaction, a matching policy diagnostic and unchanged balances and spending counters.

## Build & test

```sh
cargo test --offline --locked -p merchant-policy
npm test
python3 -m unittest discover -s tests
```

The native suite covers 2 arithmetic, 8 policy and 4 composed-account tests. Only rebuilding the policy WASM requires the `wasm32v1-none` target and Stellar CLI 30.0.1:

```sh
stellar contract build --locked --package merchant-policy --profile release
```

The checked build used Soroban SDK 28.0.0 and stellar-accounts 0.8.0. Its Protocol 28 module is 12,045 bytes and exports `install`, `enforce`, `uninstall` and `snapshot`. SHA-256: `792fe614e7cc438d67a55da1fd68f87b5061a25930aba399fb5406127bd81b45`.

## Deploy

This checkout is private. Neither a direct Testnet transfer nor a hosted x402 settlement has been verified. The [operator entry points](payments/operator.mjs) take explicit configuration and a local signer, not keys from a CLI or environment. Live receipts: TBD-post-build:verified-testnet-receipts

## How to run

After Quickstart, `sh scripts/demo.sh` runs the native composed tests, 10 offline JavaScript tests and 7 Python receipt-validator tests. It takes no arguments and has no live mode. A failed check exits nonzero instead of printing the final fixture label.

## Roadmap

Verify the deployed account and rule, then a direct transfer and refusal receipts. Verify hosted x402 separately by matching the facilitator result and paid HTTP response to the actual Testnet transfer. Keep any later recording or release clear about which of these checks passed.

## License

The project code is not yet licensed for reuse. The bundled build kit’s license does not cover Leash. The owner must choose a project license before public release.
