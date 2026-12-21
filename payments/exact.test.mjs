import assert from "node:assert/strict";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { x402Client } from "@x402/core/client";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader,
  encodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { makeExactClient, payResource } from "./exact.mjs";
import { makeResource } from "./resource.mjs";

const url = "https://merchant.example/report";
const payer = StrKey.encodeContract(Buffer.alloc(32, 3));
const merchant = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const expected = { payTo: merchant, amount: "10000000" };
const offer = { ...expected, network: "stellar:testnet", scheme: "exact",
  asset: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  maxTimeoutSeconds: 60, extra: {} };
const challenge = { x402Version: 2, resource: { url }, accepts: [offer] };
// Not a signature or ledger hash. Facilitator callbacks are local spies only.
const receipt = { success: true, network: offer.network, transaction: "offline-fixture-17" };
const unsigned = (c, q) => ({ x402Version: 2, resource: c.resource, accepted: q,
  payload: { fixture: "unsigned" } });

function fixture({ verify = { isValid: true }, settle = receipt } = {}) {
  const events = [], requests = [];
  let verified;
  const resource = makeResource({ url, requirements: offer,
    verify(p, q) {
      events.push("verify"); verified = [p, q];
      assert.deepEqual(q, offer); assert.deepEqual(p, unsigned(challenge, offer));
      if (verify instanceof Error) throw verify;
      return verify;
    },
    settle(p, q) {
      events.push("settle"); assert.strictEqual(p, verified[0]); assert.strictEqual(q, verified[1]);
      if (settle instanceof Error) throw settle;
      return settle;
    },
    content() { events.push("resource"); return "private fixture report"; }
  });
  return { events, requests, resource,
    deps: {
      fetch(input, init) {
        const req = new Request(input, init); requests.push(req);
        if (requests.length === 1) events.push("challenge");
        return resource(req);
      },
      createPayload(c, q) { events.push("payload"); return unsigned(c, q); }
    }
  };
}

test("official v2 challenge, one paid retry, verified and settled before delivery", async () => {
  const f = fixture();
  const res = await payResource(url, expected, f.deps);
  assert.equal(res.status, 200); assert.equal(await res.text(), "private fixture report");
  assert.deepEqual(f.events, ["challenge", "payload", "verify", "settle", "resource"]);
  assert.equal(f.requests.length, 2);
  assert.ok(f.requests.every(r => r.url === url && r.redirect === "error"));
  assert.equal(f.requests[0].headers.has("PAYMENT-SIGNATURE"), false);
  assert.deepEqual(decodePaymentSignatureHeader(f.requests[1].headers.get("PAYMENT-SIGNATURE")), unsigned(challenge, offer));
  assert.equal(decodePaymentResponseHeader(res.headers.get("PAYMENT-RESPONSE")).transaction, receipt.transaction);
});

test("only initialize the official client, never authorize or connect in this test", () => {
  const unused = () => assert.fail("no signing in an offline constructor");
  assert.ok(makeExactClient(payer, { assertPayerEntry: unused, signAuthEntry: unused,
    authorizeEntry: unused }) instanceof x402Client);
  assert.throws(() => makeExactClient(merchant, {}));
});

function required(c) {
  return new Response(null, { status: 402, headers: { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(c) } });
}

test("challenge must be v2 and bind an unambiguous exact price, destination and URL", async () => {
  const other = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 9));
  const responses = [new Response(null), Response.redirect(url + "/other"),
    new Response(null, { status: 402 }),
    ...[{ ...challenge, x402Version: 1 }, { ...challenge, resource: { url: url + "?extra" } },
      { ...challenge, resource: { url: "https://elsewhere.example/report" } },
      { ...challenge, accepts: [] }, { ...challenge, accepts: [offer, offer] },
      ...[{ payTo: other }, { network: "stellar:pubnet" }, { amount: "10000001" }, { asset: payer }]
        .map(change => ({ ...challenge, accepts: [{ ...offer, ...change }] }))].map(required)];
  for (const res of responses) {
    let fetched = 0, created = 0;
    await assert.rejects(payResource(url, expected, { fetch() { fetched++; return res; },
      createPayload() { created++; return unsigned(challenge, offer); } }));
    assert.equal(fetched, 1); assert.equal(created, 0);
  }
});

test("only the selected requirements reach the payload factory, not the other offer", async () => {
  const f = fixture(), normalFetch = f.deps.fetch;
  let requests = 0;
  f.deps.fetch = (u, init) => ++requests === 1
    ? required({ ...challenge, accepts: [{ ...offer, amount: "1" }, offer] }) : normalFetch(u, init);
  f.deps.createPayload = (c, q) => {
    assert.deepEqual(c.accepts, [offer]); assert.deepEqual(q, offer); return unsigned(c, q);
  };
  assert.equal((await payResource(url, expected, f.deps)).status, 200);
  assert.equal(requests, 2);
});

test("failed verification skips settlement; refused or ambiguous settlement never serves content", async () => {
  for (const [overrides, calledSettle] of [
    [{ verify: { isValid: false } }, false], [{ verify: new Error("offline unavailable") }, false],
    [{ settle: { ...receipt, success: false } }, true], [{ settle: new Error("uncertain") }, true],
    [{ settle: { success: true } }, true], [{ settle: { ...receipt, network: "stellar:pubnet" } }, true]
  ]) {
    const f = fixture(overrides);
    const res = await payResource(url, expected, f.deps);
    assert.equal(res.ok, false); assert.doesNotMatch(await res.text(), /private fixture report/);
    assert.equal(f.requests.length, 2);
    assert.deepEqual(f.events, ["challenge", "payload", "verify", ...(calledSettle ? ["settle"] : [])]);
  }
});

test("fixed merchant route refuses unrelated requests and mismatched payloads before verification", async () => {
  const f = fixture();
  const good = unsigned(challenge, offer);
  for (const [input, method, value] of [[url + "?payTo=" + payer, "GET", good],
    [url, "POST", good], [url, "GET", { ...good, accepted: { ...offer, payTo: payer } }],
    [url, "GET", { ...good, resource: { url: url + "/other" } }], [url, "GET", { ...good, x402Version: 1 }]]) {
    const res = await f.resource(new Request(input, { method,
      headers: { "PAYMENT-SIGNATURE": encodePaymentSignatureHeader(value) } }));
    assert.equal(res.ok, false);
  }
  assert.deepEqual(f.events, []);
});
