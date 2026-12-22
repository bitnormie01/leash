<!-- readme-schema: R2-contract-protocol v1 + event-overlay -->
# Leash

**A spending leash for AI agents on Stellar: a budget, an approved-merchant list and a cap per merchant, enforced by the smart account itself.**

Leash is for developers and small teams who want an agent to buy things without giving it control of the wallet. The owner sets a rolling budget, names the merchants the agent may pay and caps each one. A payment outside those limits fails on chain, whatever the agent's software does.

[![Watch the 2-minute demo](media/leash-demo-thumb.png)](media/leash-demo.mp4)

**[Demo video, 2 minutes](media/leash-demo.mp4)** ([captions](media/leash-demo.srt)): narrated by a synthetic voice over real output and explorer pages from the 22 December Testnet run. The terminal output is re-typeset, and the x402 facilitator shown is self-run.

It runs on Stellar Testnet. To check the live receipts you need Node.js 22.12+ and no key:

```sh
npm ci --ignore-scripts
npm run verify:testnet
```

## Demo

The same story runs twice: on Testnet in USDC, and offline in the Soroban host. Budget 10, merchant A capped at 6, merchant B at 8.

| Agent requests | Result | Why | Testnet receipt |
| --- | --- | --- | --- |
| Pay A 6 | Allowed | Within both limits | [b13be6f8…](https://stellar.expert/explorer/testnet/tx/b13be6f83ba1078ad7bfef21ac63f2a5335c6af5deabf14a759f7919c1ed00e3) |
| Pay an unlisted address 1 | Failed: `NotAllowed` | Not on the list | [b6cd33e2…](https://stellar.expert/explorer/testnet/tx/b6cd33e2566c875c0bd779bc46b6c7bb7d904aeba8d552c8d92c8871bd106816) |
| Pay A 1 more | Failed: `MerchantCap` | A has had its full 6 | [74ab5bd5…](https://stellar.expert/explorer/testnet/tx/74ab5bd5f8c45729c930c91840b43989a881fb17fa77d2b05514ae6219ed97e1) |
| Pay B 5 | Failed: `SpendingLimitExceeded` | B has room, the budget has 4 left | [54d97384…](https://stellar.expert/explorer/testnet/tx/54d9738443e6d90db51bfb351dba71ee58194b921263b1817f82d3c16196d1bf) |

The three failures are real ledger transactions, submitted on purpose and recorded as `FAILED` with the policy's own error code. Balances and both spending meters did not move.

A fifth receipt is an x402 v2 purchase: the merchant answered 402, the smart account signed, and the paid request returned 200 ([2dbfad0f…](https://stellar.expert/explorer/testnet/tx/2dbfad0fa415bbd652a6f00cb1d7647a5c80a0715f9809e57defa484f0a5c558), 1 USDC). The facilitator was the released `@x402/stellar` code **run by us on localhost, not a hosted service**, and the paying account carries the merchant policy only. See [What is unfinished](#roadmap) for why.

## What it does

- The owner's rule manages the account. The agent's rule can only call `transfer` on Testnet USDC, so it cannot change limits, add signers or switch tokens.
- A custom Soroban policy, [`merchant-policy`](contracts/merchant-policy/src/policy.rs), allows only listed recipients and caps the total each one receives in a rolling window.
- OpenZeppelin's released spending-limit policy caps the total across all merchants. Both policies must approve every debit.
- An x402 client binds one signature to one reviewed offer: URL, network, token, amount and recipient.

## Quickstart

From the checkout root, in a POSIX shell (Git Bash on Windows), with Rust via `rustup` (the [toolchain file](rust-toolchain.toml) selects 1.100.1), Node.js 22.12+ with npm, and Python 3.11+ as `python3`. Prepare the locked dependencies once, with network access:

```sh
cargo fetch --locked
npm ci --ignore-scripts
```

Then run the demo offline:

```sh
sh scripts/demo.sh
```

No wallet, credentials, environment variables, faucet or Stellar CLI are needed. It runs the composed account tests in the native Soroban host (the four `LOCAL_SOROBAN` lines, in base units rather than USDC), the offline x402 tests and the receipt-validator tests. The last line, `OFFLINE_FIXTURE`, labels the offline x402 test; it is not a receipt.

## Built at Stellar Hacks: Full Orbit

Built during the event: the [merchant policy](contracts/merchant-policy/src/policy.rs), [composed account tests](contracts/merchant-policy/tests/composed.rs), [Stellar x402 bridge](payments/stellar-bridge.mjs), [Testnet scripts](scripts/testnet/) and [receipt validator](tools/proof.py). The smart account, spending-limit policy and Ed25519 verifier are OpenZeppelin's; the x402 protocol code is from x402. Planning notes and build tooling used during the event were removed from the tree before publication; they remain in the git history.

## Contract addresses

Stellar Testnet. Full record: [`evidence/testnet/contracts.json`](evidence/testnet/contracts.json).

| Contract | ID | Code |
| --- | --- | --- |
| Merchant policy | [`CAJYSCUPWDHQHRVSL5JLNE7H5NL5LZCBSYHHSG2EHESGTHCLLIOOY7CT`](https://stellar.expert/explorer/testnet/contract/CAJYSCUPWDHQHRVSL5JLNE7H5NL5LZCBSYHHSG2EHESGTHCLLIOOY7CT) | this repo, `792fe614…` |
| Budget account (both policies) | [`CBZFAKFYDCJWKDJ2RDKUNKDMB5HJE2LQVHBRVP3TKFB5IRRFWD4VZSJS`](https://stellar.expert/explorer/testnet/contract/CBZFAKFYDCJWKDJ2RDKUNKDMB5HJE2LQVHBRVP3TKFB5IRRFWD4VZSJS) | OpenZeppelin v0.8.0 |
| x402 account (merchant policy) | [`CCZCB4E2EVAPI2OOP6QMJOLUIYKU5DRTYLOEZGYRPOT4LQOTNS6JDTH4`](https://stellar.expert/explorer/testnet/contract/CCZCB4E2EVAPI2OOP6QMJOLUIYKU5DRTYLOEZGYRPOT4LQOTNS6JDTH4) | OpenZeppelin v0.8.0 |
| Spending-limit policy | [`CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5`](https://stellar.expert/explorer/testnet/contract/CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5) | OpenZeppelin, published instance |
| Ed25519 verifier | [`CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4`](https://stellar.expert/explorer/testnet/contract/CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4) | OpenZeppelin, published instance |

`npm run verify:testnet` reads the ledger and checks the code hashes, both agent rules, every receipt's amount and recipient, and the policy error inside each failed transaction. It reads diagnostics from the public RPC, which keeps them for about a week; after that Horizon still shows each transaction and its `FAILED` status.

## How it works

Both policies must approve the same transfer. The budget and each merchant cap count debits over the last 17,280 ledgers (about a day), not a calendar day: a debit at ledger L expires at L + 17,280. Each rule supports up to 8 merchants and 32 live debits per merchant. Even with money left, a 33rd live debit returns `HistoryFull`; it cannot displace an earlier payment.

The x402 v2 client checks the requested URL, Testnet USDC asset, network, exact amount and recipient before authorizing one paid retry, and never retries on its own.

## Security notes

- Unaudited prototype. Testnet only; do not use it to hold real funds.
- The keys behind the Testnet accounts were disposable and are not in this repository.
- The offline tests replace the owner's and agent's signatures with test delegates inside the host. The Testnet receipts use real Ed25519 signatures.
- The agent key can spend up to the limits until the owner removes its rule. Limits bound the loss; they do not prevent misuse within them.
- The x402 account has per-merchant caps but no overall budget.

## Build & test

```sh
cargo test --offline --locked -p merchant-policy
npm test
python3 -m unittest discover -s tests
```

14 Rust tests (2 arithmetic, 8 policy, 4 composed-account), 21 Node tests and 10 Python tests. Rebuilding the WASM also needs [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.0.1:

```sh
stellar contract build --locked --package merchant-policy --profile release
```

The result is 12,045 bytes, SHA-256 `792fe614e7cc438d67a55da1fd68f87b5061a25930aba399fb5406127bd81b45`, exporting `install`, `enforce`, `uninstall` and `snapshot`. It is pinned to soroban-sdk 28.0.0 and stellar-accounts 0.8.0, the release the deployed account runs.

## Deploy

To reproduce the whole Testnet run with your own throwaway accounts, after the build above (`openssl` is needed for the local x402 HTTPS certificate):

```sh
node scripts/testnet/deploy.mjs
node scripts/testnet/pay.mjs
node scripts/testnet/x402.mjs --self-run
npm run verify:testnet
```

These scripts overwrite `evidence/testnet/` with your own receipts. Keys are generated into the git-ignored `artifacts/private/`; Friendbot and the Testnet order book supply XLM and USDC, so nothing costs money. The only environment variable is the optional `X402_FACILITATOR_URL`, which selects a hosted facilitator when you omit `--self-run`.

Testnet rent is high at the moment: uploading this 12 KB contract cost about 950 test XLM, more than the 32-bit transaction fee field can hold (429 XLM). `stellar contract deploy` therefore fails; the [scripts](scripts/testnet/lib.mjs) wrap such a transaction in a fee bump, whose fee is 64-bit.

## How to run

Setup: the two commands under [Quickstart](#quickstart). Demo: `sh scripts/demo.sh` (offline, no arguments, nonzero exit on any failed check). Live evidence: `npm run verify:testnet`. No environment variables or secrets.

## Roadmap

What is unfinished, plainly:

- **No hosted x402 settlement.** The public facilitator at `x402.org` refused the smart-account payment: simulated fee 6,602,599 stroops against its 50,000 ceiling, mostly state rent ([record](evidence/testnet/x402-refusals.json)).
- **x402 and the overall budget do not combine yet.** The released x402 Stellar verifier (checked in 2.34.0 and 2.35.0) rejects a payment that emits any contract event besides the transfer, and OpenZeppelin's spending-limit policy emits one. So the x402 account uses the merchant policy alone, which emits none. The fix belongs upstream: the verifier would need to allow events from the payer's own policies.
- No owner interface; the scripts are the operator path. No audit, no mainnet.

Next: an upstream change to the x402 verifier, a hosted settlement once fees allow, and a small owner UI for limits and revocation.

## License

The project code is released under the [MIT License](LICENSE). Dependencies keep their own licenses.
