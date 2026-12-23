# Payments Implementation Plan

**Goal:** Offline x402 merchant and C-payer adapter.
**Architecture:** Accept only the intended Testnet quote and use the SDK’s C-address authorization hook. Receipt transport is injected; local fixtures are never claimed as online payments.
**Tech Stack:** Node >=22.12; smart-account-kit 0.11.1; @stellar/stellar-sdk 17.4.0; @x402/stellar and @x402/core 2.34.0
**Source spec:** docs/superpowers/specs/2026-12-21-leash-payments-design.md

For agentic workers: execute one scoped task via the assigned executor. Every green command is rerun by the lead; only the lead commits. A gated task stays pending if necessary access, authorization or objective evidence is missing. Product tests described below have not run during architecture.

---

### Task 4: Bind x402 offers to a pinned Testnet merchant and C-account signer

**Files:**
- Create: `package.json`
- Create: `package-lock.json`
- Create: `payments/quote.mjs`
- Create: `payments/signer.mjs`
- Test: `payments/quote.test.mjs`
- Test: `payments/signer.test.mjs`

**Effort:** high
**Model tier:** top
**Provides:** `checkQuote(requirements, expected) -> void`, `makeSigner(address, bridge) -> ClientStellarSigner`
**Requires:** None

- [ ] **Step 1: Write the failing test**
Write Node node:test cases for exact fee-token integer strings, destination and strict intended resource; 0, negative, wrong network, wrong asset, absent amount, non-C payer and unrelated recipient each fail before invoking a signer. Include hand-built no-secret entry objects and a callback spy to check auth request forwarding, expiration and network. Assert the exact scheme can be constructed with makeSigner.

```text
const good={scheme:"exact",network:"stellar:testnet",asset:"CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",payTo:recipient,amount:"10000000"};
assert.doesNotThrow(()=>checkQuote(good,{payTo:recipient,amount:"10000000"}));
for (const change of [{network:"stellar:pubnet"},{amount:"0"},{amount:"-1"},{payTo:other}])
  assert.throws(()=>checkQuote({...good,...change},{payTo:recipient,amount:"10000000"}));
```
- [ ] **Step 2: Run to confirm it fails**
Run: `node --test payments/quote.test.mjs payments/signer.test.mjs`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Package is private, uses ESM, engines.node >=22.12, scripts.test = node --test payments/*.test.mjs. Exact dependencies: @x402/stellar and @x402/core 2.34.0, @stellar/stellar-sdk 17.4.0, smart-account-kit 0.11.1. Generate lockfile with npm install --package-lock-only --ignore-scripts. Validate all addresses with SDK StrKey helpers (payment acceptor may be G or C, test payer must be a valid C); tests can derive deterministic public address encodings from fixed bytes, not secret keys. checkQuote compares scheme/network/token/canonical positive integer/payTo/amount exactly; max i128 170141183460469231731687303715884105727. Reject unbound recipient/different amount. Keep callbacks injected; never invoke a wallet here. Verify the installed .d.ts for bridge return shapes and the official constructor. Include tests proving wrong passphrase or nonpositive/noninteger ledger never reaches the injected bridge. Verify bridge.assertPayerEntry is callable at construction and explicitly validate the account on the authorization entry, not by assuming the hook’s second argument has an address field.

```text
import {StrKey} from "@stellar/stellar-sdk";
const pass="Test SDF Network ; September 2015";
export function makeSigner(address,bridge){
  if(!StrKey.isValidContract(address)) throw Error("C-payer required");
  if(typeof bridge.signAuthEntry!=="function"||typeof bridge.authorizeEntry!=="function") throw Error("missing signer bridge");
  return {address,signAuthEntry:(entry,opts)=>bridge.signAuthEntry(entry,opts),
    authorizeEntry:(entry,signer,until,network)=>{
      if(network!==pass || !Number.isSafeInteger(until) || until<=0) throw Error("invalid authorization request");
      bridge.assertPayerEntry(entry,address);
      return bridge.authorizeEntry(entry,signer,until,network);
    }};
}
```
- [ ] **Step 4: Run to confirm it passes**
Run: `npm ci --ignore-scripts && node --test payments/quote.test.mjs payments/signer.test.mjs && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: validate testnet quotes and adapt a contract account signer`

### Task 5: Run the paid resource handshake against an injected transport

**Files:**
- Create: `payments/exact.mjs`
- Create: `payments/resource.mjs`
- Test: `payments/exact.test.mjs`

**Depends on:** Task 4
**Effort:** high
**Model tier:** top
**Provides:** `payResource(url, expected, deps) -> Promise<Response>`
**Requires:** `checkQuote(requirements, expected) -> void`, `makeSigner(address, bridge) -> ClientStellarSigner`

- [ ] **Step 1: Write the failing test**
Create a fixed local resource with the x402 v2 PAYMENT-REQUIRED challenge. Inject in-memory fetch and fake unsigned public callbacks; tests are a protocol-shape fixture, not hosted proof. Check one initial fetch/one authorized retry on success, zero retries after invalid challenge, failed verification never releases content, a settle failure never returns the resource. Compare response header settlement ID with the fixture result, not an ad hoc success boolean.

```text
assert.equal((await payResource(url,expected,ok)).status,200);
assert.deepEqual(ok.calls,["challenge","payload","verify","settle","resource"]);
await assert.rejects(payResource(url,expected,wrongMerchant));
assert.equal(wrongMerchant.calls.includes("payload"),false);
assert.notEqual((await payResource(url,expected,failedSettle)).status,200);
```
- [ ] **Step 2: Run to confirm it fails**
Run: `node --test payments/exact.test.mjs`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Use official x402 core HTTP transport serializers rather than a homegrown protocol; validate x402Version=2, requested URL exactly, no cross-origin redirects, one exact expected accepted quote using checkQuote(requirements, expected). No cached payment or blind retries. Construct registered exact client using makeSigner(address, bridge), x402Client and ExactStellarScheme. Accept injected createPayload/fetch for testability; production bridge implementations only via gated operator. Server returns HTTP 402 without signed-payment header; verify and settle the same requirements/payload; deliver content only after success with official payment-response header. Any error is terminal for that request, no automatic repeat monetary actions. Do not log credentials, payload or full headers. Bind protected resource to a fixed server route, not client-chosen payee.

Use exactly these upstream contracts: `checkQuote(requirements, expected) -> void`, `makeSigner(address, bridge) -> ClientStellarSigner`.

```text
payResource(url, expected, deps):
  response = await deps.fetch(url, {redirect:"error"}); if status != 402: throw UnexpectedChallenge
  challenge = deps.decodeRequired(response); require challenge.x402Version == 2 && challenge.resource.url == url
  selected = exactly one accepted entry matching expected, Testnet and exact; checkQuote(selected,expected)
  payload = await deps.createPayload(challenge,selected); retry once with deps.encodePayment(payload)
  return the paid response unmodified; non-2xx is a refusal, not a payment success
merchant(request): absent payment => 402 with protocol challenge
  invalid verify => 402; failed settle => non-2xx; success => 200 with paid body and protocol receipt
```
- [ ] **Step 4: Run to confirm it passes**
Run: `node --test payments/exact.test.mjs && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: exercise the x402 challenge and paid retry without live signing`

### Task 7: Wire the released headless signer and challenge/resource transports

**Files:**
- Create: `payments/stellar-bridge.mjs`
- Create: `payments/operator.mjs`
- Test: `payments/stellar-bridge.test.mjs`

**Depends on:** Task 4, Task 5
**Effort:** high
**Model tier:** top
**Provides:** `wireAccountBridge(config, localSigner, signFn) -> object`
**Requires:** `makeSigner(address, bridge) -> ClientStellarSigner`, `payResource(url, expected, deps) -> Promise<Response>`

- [ ] **Step 1: Write the failing test**
Use generated public test-only unsigned XDR entry with deterministic public IDs and a recording, non-signing function. Verify the exact rule, expiration, network and account Wasm digest scheme passed to the official API. Also perform the full task-5 challenge / paid retry through the released account-bridge adapter with an injected non-signing primitive, so neither a fake end-to-end signer nor a real key is used. Assert one payload, exactly one merchant verification, one settle and one content delivery. Reject mismatch in decoded entry, token, payer, merchant, amount, passphrase, unknown code hash, unlisted signers or unintended invocation subtree before calling the function.

```text
assert.deepEqual(captured.options.contextRuleIds,[expected.ruleId]);
assert.equal(captured.options.expiration,until);
assert.equal(captured.options.networkPassphrase,"Test SDF Network ; September 2015");
assert.equal(captured.signers[0],localSigner);
assert.equal(captured.count,1);
```
- [ ] **Step 2: Run to confirm it fails**
Run: `node --test payments/stellar-bridge.test.mjs`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Use the published headless signAuthEntryWithSigners API; obtain an already configured, gated, local signer object by injection rather than opening a key file in normal code. In tests pass signFn that records arguments without signing. Production transport wraps the installed @x402/core official HTTP serializers/decoders, exact server/client and named HTTPS facilitator. Only the operator can bind a live signer; Node import must not read env, make an RPC call or sign. Decode and re-encode XDR across potential distinct SDK copies; do not pass one SDK's class instance to another. Assert entry credentials bind to config.payer, direct configured token transfer, source account, payTo and amount of this offer; reject ambiguity and unexpected sub-invocations. Publication of signable material is forbidden. Provide a no-network self-test and a separate operator-only invocation documented in task 9. Never implement signing/digest primitives yourself.

Use exactly these upstream contracts: `makeSigner(address, bridge) -> ClientStellarSigner`, `payResource(url, expected, deps) -> Promise<Response>`.

```text
import {KNOWN_AUTH_DIGEST_SCHEMES,signAuthEntryWithSigners} from "smart-account-kit";
// After validating the unsigned entry, network, positive expiration and configured agent rule:
const opts={networkPassphrase:"Test SDF Network ; September 2015",
  authDigestScheme:KNOWN_AUTH_DIGEST_SCHEMES[config.walletWasmHash],
  contextRuleIds:[config.usdcRuleId], expiration:validUntilLedgerSeq};
if(!opts.authDigestScheme) throw Error("unknown deployed account build");
const signed=await signFn(entry,[localSigner],opts); // default signFn: signAuthEntryWithSigners
// Serialize using the pinned SDK, reparse to the original x402 entry type, then return it.
```
- [ ] **Step 4: Run to confirm it passes**
Run: `node --test payments/stellar-bridge.test.mjs payments/exact.test.mjs && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: bind the released account kit to an x402 authorization entry`
