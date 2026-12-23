# Brief — Leash (idea-forge Step 4)

> **BLOCKED — historical rejection evidence, not an approved Idea Forge baton.** Restored 2026-12-23 from original 2026-12-17 artifact (source dated original artifact (private provenance retained)). Head-to-head result: **lose (Working product tie, Innovation loss, Market fit tie, Code quality tie)**. The kit requires a decisive win and no clear loss. Historical build continuation cannot retroactively pass this gate. Internal builder instruction and shortlist path omitted in this public-safe derivative. See [restoration runsheet](../../guide/2026-12-23-stellar-hacks-full-orbit-runsheet.md).


Event: Stellar Hacks: Full Orbit (DoraHacks) — https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail
Deadline: **2026-12-29 20:00 UTC** ("The DoraHacks countdown is the official clock. Late submissions are not accepted.")


## Problem
People who let an AI agent pay for things have to hand it spending power. An agent that loops, is tricked or has a bug can spend too much or pay the wrong party.
The owner needs limits that are enforced on-chain by the account itself, not by the agent's own good behaviour: how much per day, which merchants, and how much to each one.
The organizer lists this need as a Medium prompt on the Ideas tab ("Agent wallet with real limits").

## Solution
An agent's smart account that pays over x402 only within a daily budget, only to merchants you approve, and with a cap for each merchant.

## Must-have demo features
1. A smart account for the agent with a daily budget, an approved-merchant list and a per-merchant cap, all enforced on testnet.
2. An x402 payment from that smart account to an approved merchant that succeeds.
3. Two refused attempts that revert on-chain: a payment to an unapproved merchant and a call that goes over budget.

## Target track(s)
The event has no official tracks ("No required theme, no required tech"). In this run's mixtape areas: **T2 smart accounts** (primary) and **T1 agent payments**.

## Judging criteria (published)
From the Details tab and Rules §5, verbatim, out of 100:
- **Working product — 30:** "Does it build, run and do what your README says?"
- **Innovation — 25:** "Is this new for Stellar, or a real twist on a known idea?"
- **Market fit — 25:** "Who is it for, and would they actually use it?"
- **Code quality — 20:** "Would another developer trust it and build on it?"
- "Anything the judges can't confirm counts as not done, so be upfront about what's finished." "Ties go to the higher Working product score." Judges "clone, build and run submissions, check on-chain references".
- Ideas tab: "originality is judged against what already exists"; "A sharp, working "mild" project beats an unfinished moonshot."

## Why it wins
- Market fit: the organizer asked for this directly, so the user and the need are easy for a judge to see.
- The demo is easy to check: one payment goes through and two are refused, all verifiable on testnet.
- The possible twist: a merchant allowlist tied to the x402 payee together with a per-merchant cap, on top of a daily budget. The red-team suggests publishing it as a reusable policy crate.
- A second possible contribution: showing that an x402 payment from a smart account settles, if nobody has shipped that. This is unconfirmed.
- Honest limit: the head-to-head verdict is **lose** (Working product tie, Innovation loss, Market fit tie, Code quality tie).
- Strongest prior art: OpenZeppelin's stock Spending Limit policy already gives the daily budget, and Stellar docs already describe allowlists. REAPP (per-agent limits and AP2 mandates naming merchants), Nido wallet (on-chain spending limits), Policywright and Cards402 sit close by.
- The idea is the organizer's Ideas-tab prompt almost word for word, so other private builds are likely doing the same thing.

## Demo money shot
The agent pays an approved merchant and the payment succeeds. It then tries to pay a merchant that is not approved, and the transaction reverts. It then makes a call that exceeds the budget, and that reverts too.

## Out of scope (explicit)
- Mainnet funds. The demo stays on testnet.
- Payments over MPP; the demo is about x402.
- A wallet product, card issuance or an agent marketplace.
- A new spending-limit policy where the stock OpenZeppelin one already does the job.
- AP2 mandates and limits shared across several agents.
- A security audit of the smart-account client kits.

## Feasibility notes for the architect (primitives, not design)
Verbatim lines carry their pack file in brackets (`docs/resources/2026-12-16-stellar-hacks-full-orbit/`).
- [sponsors/smart-accounts.md] Smart Account Kit https://github.com/stellar/smart-account-kit — "TypeScript client for OpenZeppelin smart accounts: passkeys, multiple signers, spending-limit policies."
- [sponsors/smart-accounts.md] npm `smart-account-kit` (version not stated); Node >=22.12.0; `pnpm add smart-account-kit @stellar/stellar-sdk@^17.4.0`.
- [sponsors/smart-accounts.md] Config: `rpcUrl`, `networkPassphrase`, `accountWasmHash`, `webauthnVerifierAddress`; optional `relayerUrl`, `storage`, `ed25519VerifierAddress`, `defaultPolicies`, `indexerUrl` (Mercury default).
- [sponsors/smart-accounts.md] `policies.add(contextRuleId, policyAddress, installParams)`; `rules.add(contextType, name, signers, policies, validUntil?)`.
- [sponsors/smart-accounts.md] `signers.addDelegated(contextRuleId, address)`
- [sponsors/smart-accounts.md] Spending limit: `kit.convertPolicyParams('spending_limit', createSpendingLimitParams(limitStroops, LEDGERS_PER_DAY))` then `signAndSubmitAdmin`.
- [sponsors/smart-accounts.md] Recommended account build: stellar-accounts v0.8.0, wasm hash starting `c514d35e…` (truncated in my extract; gap).
- [sponsors/smart-accounts.md] Warnings: "unaudited integration software"; the default deployer keypair is public and shared, so never fund it on mainnet; set `relayerUrl` or your own deployer secret.
- [sponsors/agent-payments-x402-mpp.md] Coinbase's open protocol for per-request HTTP payments; on Stellar it uses Soroban authorization (signed auth entries).
- [sponsors/agent-payments-x402-mpp.md] Networks: testnet (`stellar:testnet`) and mainnet. Assets: any SEP-41 token, default USDC.
- [sponsors/agent-payments-x402-mpp.md] USDC testnet: issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5, SEP-41 contract CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA.
- [sponsors/agent-payments-x402-mpp.md] OpenZeppelin Relayer x402 plugin (/verify, /settle, /supported; x402 v2 spec), testnet https://channels.openzeppelin.com/x402/testnet
- [sponsors/agent-payments-x402-mpp.md] Packages and repos: npm `x402-stellar`; https://github.com/stellar/x402-stellar ; https://github.com/coinbase/x402 ; https://github.com/OpenZeppelin/relayer-plugin-x402-facilitator.
- [sponsors/agent-payments-x402-mpp.md] No function signatures or code samples captured for either library.
- [sponsors/stellar-sdf-core.md] "Mainnet and testnet both run Protocol 30 "Bell". Use Stellar CLI 30.0.1, Soroban Rust SDK 30.0.0 and JavaScript SDK 17.4.0 (Node 22.12 or later)."
- UNVERIFIED: the policy contract interface (entry-point signatures) for a custom allowlist and per-merchant cap; the OpenZeppelin Contracts docs were not read for the pack.
- UNVERIFIED: the spending-limit policy contract address and webauthn verifier addresses on testnet.
- UNVERIFIED: whether any stock OpenZeppelin or Smart Account Kit policy provides a merchant allowlist or per-merchant cap.
- [red-team: _passes/06-redteam-r3.md] OZ Spending Limit policy tracks cumulative spending of transfer calls within a rolling window, per token, with the window counted in ledgers.
- [red-team: _passes/06-redteam-r3.md] The @x402/stellar README documents only createEd25519Signer, and Stellar's agentic-payments skill sets the payer up as a classic G... keypair; neither says a smart-account payer works with the facilitators.
- [red-team: _passes/06-redteam-r3.md] Fallback is a plain SAC transfer through the policy, which loses the x402 claim.
- **Day-1 external dependency:** UNVERIFIED — confirm on testnet that an x402 payment whose payer is an OpenZeppelin smart account (C-address with custom __check_auth) settles through a facilitator.
- **Main risk (red-team):** The idea is the organizer's own Medium prompt built from a stock OZ spending limit plus a documented allowlist pattern, with REAPP and Nido nearby, and the smart-account x402 payer it depends on is undocumented.
