# Leash

**Give your AI agent an allowance on Stellar, watch what it buys, and take it back.**

Leash is the **buyer's** side of agent payments. You keep a smart account that only your passkey controls. Your agent gets its own key with a leash: a total budget, up to eight approved payees with a cap each, and an expiry. The agent buys things with [x402](https://www.x402.org/) through an MCP tool; the account itself refuses anything past the leash, whatever the agent's software or prompt does.

Stellar **Testnet only**. Unaudited. Test money.

**Live owner console (Testnet, passkey):** https://bitnormie01.github.io/leash/

[![Watch the demo](media/leash-demo-thumb.png)](media/leash-demo.mp4)

**[Demo video](media/leash-demo.mp4)** ([captions](media/leash-demo.srt)), narrated by a synthetic voice.

## Run it

Node.js 22.12+. No keys, no setup, nothing to pay:

```sh
npm ci --ignore-scripts
npm run demo      # about 2 minutes: new account, leash, agent buys over MCP, refusals, revoke
npm run verify    # read the recorded run back from the ledger
npm run console   # owner console on http://localhost:4020
```

`npm run demo` uses a software stand-in for the passkey so it can run unattended. The console uses your browser's real passkey.

### The owner console

1. **Create passkey and account.** The page deploys an OpenZeppelin smart account owned by your passkey and puts 10 test USDC in it. It also keeps a throwaway *fee key* in the browser: it pays network fees and cannot move the account's money.
2. **Set the leash.** Budget, days until expiry, payees and caps. "Make two test shops" creates two funded payees.
3. **Watch.** Remaining budget, spend per payee, expiry, recent payments. Anyone can watch an account read-only with `?account=C...&rule=1`.
4. **Revoke** with the passkey.

To let an agent use that leash, click **Download agent config**, start a shop, and add the MCP server to your agent:

```sh
npm run shop -- --pay-to G...            # an x402 shop on 127.0.0.1:4021 (/report 1 USDC, /dataset 3 USDC)
claude mcp add leash --env LEASH_CONFIG=/path/to/leash.json -- node /path/to/repo/src/mcp.js
```

The server has two tools: `leash_status` and `buy(url)`. `leash.json` holds the agent's key, a demo key in a plain file. Its loss is bounded by the leash.

## What happened on Testnet

Budget 5 USDC for 7 days; shop A capped at 4, shop B at 5, shop C not listed. Paid through the public **hosted x402 facilitator** at `x402.org`, unmodified.

| Agent asks to | Result | Ledger receipt |
| --- | --- | --- |
| pay shop A 1 USDC | paid, fee 0.0014 XLM | [78e4dd82](https://stellar.expert/explorer/testnet/tx/78e4dd82d1b6fa63c5075b50a08c14658f808565b301569bf8e4639446fe4575) |
| pay shop A 3 USDC | paid | [daf61a52](https://stellar.expert/explorer/testnet/tx/daf61a521461adebda4e04d304c5ae26396dc74cabf47232bb1558fde0b102da) |
| pay an unlisted shop 1 | FAILED: PayeeNotAllowed | [05315da3](https://stellar.expert/explorer/testnet/tx/05315da3428b0ac467f437b865639058f54a09622887e11fe539317ae5287dde) |
| pay shop A 1 more | FAILED: PayeeCapExceeded | [d6776f19](https://stellar.expert/explorer/testnet/tx/d6776f19409bd9904858c832d04c391e08f3fb45aec56b1e436f8156a05919d4) |
| pay shop B 3, with 1 left | FAILED: BudgetExceeded | [ae970f12](https://stellar.expert/explorer/testnet/tx/ae970f12163e2b6b163d11abae005fae6704d7883444ae69154a9674e725c43b) |
| pay shop B the last 1 | paid | [b3664aa8](https://stellar.expert/explorer/testnet/tx/b3664aa812a2913068aa19ecc9d8e44bd9464ca973c7da997b2159e37f467efc) |
| anything after the owner revokes ([7ab30b8e](https://stellar.expert/explorer/testnet/tx/7ab30b8ee6fdf518e3d19ec4fb4d30ea506e5136562452439bcea2f52affefe9)) | refused | |

The three FAILED rows are what a hijacked agent gets if it skips every client-side check and submits anyway: real ledger transactions, rejected by the policy. Full record: [`evidence/testnet.json`](evidence/testnet.json). `npm run verify` checks each one; the public RPC keeps the policy's error text for about a week, after which Horizon still shows the transaction, its transfer and that it failed.

| Contract | ID |
| --- | --- |
| Leash policy (this repo) | [`CCFJGWAJALPXZAJNUOUK6EYIMENPIKBYRILRSP6S4LADRRFRA4MLCNI6`](https://stellar.expert/explorer/testnet/contract/CCFJGWAJALPXZAJNUOUK6EYIMENPIKBYRILRSP6S4LADRRFRA4MLCNI6) (WASM `033acf7f…`) |
| Ed25519 verifier (OpenZeppelin) | `CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4` |
| WebAuthn verifier (OpenZeppelin) | `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F` |

Accounts run OpenZeppelin's smart account code (WASM `c514d35e…`).

## The problem, and what shows it is real

A person who lets an agent pay for APIs hands it a funded key. Limits kept in the agent's own process are only as good as the process: the x402 client library's per-payment cap is one setting away from off ([`src/agent.js`](src/agent.js) turns it off on purpose, so that only the chain is left).

Moving the limit into a smart account is the obvious fix, and on Stellar it runs into the facilitator: it rejects any payment whose simulation emits an event besides the token transfer. Two open issues report it: [x402 #3352](https://github.com/x402-foundation/x402/issues/3352) ("blocking smart-account payers with on-chain spend caps") and [#4788](https://github.com/x402-foundation/x402/issues/4788). OpenZeppelin's spending-limit policy emits such an event. The [Leash policy](contracts/leash-policy/src/lib.rs) emits none, so capped payments settle on the hosted facilitator as it is.

That is evidence that builders hit the obstacle. It is **not** evidence that anyone wants this tool: there are no users, and no user research has been done.

**Who it is for:** a developer or small team letting an agent buy data or API calls, who wants a loss bound they can see and revoke.

## How it works

- The account has two rules. Rule 0 is the owner's passkey and can do anything. The leash rule is the agent's key, valid only for `transfer` on Testnet USDC, only through the Leash policy, until its expiry ledger.
- The policy refuses a payee that is not listed, an amount past that payee's cap, or past the budget. Totals are for the life of the leash; they do not reset. A leash must expire, within 30 days.
- To change limits, revoke and create a new leash.
- **Fees.** An agent payment costs about 0.0014 XLM. Two things made smart-account payments cost 4 to 66 XLM in our earlier version: a policy that stored a growing payment history (rent on every new byte), and OpenZeppelin's account topping its records up to 30 days of rent on first use, charged to whoever sent that payment. The policy now stores a fixed-size record, and the owner prepays the storage rent when creating the leash ([`src/chain.js`](src/chain.js), `prepayStorage`).

## Limits

- Testnet, unaudited, not for real funds.
- The leash bounds the loss; it does not judge purchases. A hijacked agent can still spend the whole budget at the approved payees.
- One token (Testnet USDC). Payees are classic G accounts in the console.
- Balances are public, and so is the payee list.
- Payment history in the console covers about a day (public RPC); refused attempts are not listed.
- The fee key and agent key are demo keys in the browser's storage and a file.
- The browser passkey flow was tested with an injected software authenticator, not a hardware one.
- The demo shop sells placeholder strings. It runs on your machine.

## How this differs

**[policy-proof-kya](https://github.com/bitnormie01/policy-proof-kya)** (same author) is the **seller's** side: a shop checks that a stranger's agent is capped before lending to it on a tab. Leash is for the person who owns the agent: create the allowance, watch it, revoke it. No shop needs to check anything, and no facilitator patch is needed.

**[xenon231tech/leash](https://github.com/xenon231tech/leash)** is an unrelated project with the same name and a similar aim, started 13 December 2026: its own allowance vault contract, with more kinds of limit (daily caps, office hours, approval thresholds) and a hosted dashboard. This Leash instead uses OpenZeppelin's smart account with a small policy, a passkey owner, and stock x402 payments from the account itself. Also related: [stellar-x402-policies](https://github.com/JoseCToscano/stellar-x402-policies).

## Build and test

```sh
cargo test --locked          # policy rules in the Soroban host
npm test                     # signing, encoding, shop behaviour, evidence consistency
npm run build                # rebuild the console into docs/ (static, any host)
```

To deploy your own copy of the policy (Rust via `rustup`, [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30):

```sh
stellar contract build --package leash-policy --profile release
node src/deploy.js           # then put the printed id and hash in src/deployed.js
```

Testnet rent can be high; the upload is paid by a Friendbot-funded throwaway account. Testnet resets would remove these contracts and receipts.

## Built at Stellar Hacks: Full Orbit

Built during the event: the policy, the console, the passkey and account signing, the MCP server, the demo shop and the scripts. The smart account and verifiers are OpenZeppelin's; the x402 client, server and facilitator are from the x402 packages.

[MIT License](LICENSE).
