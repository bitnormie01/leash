import assert from "node:assert/strict";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { makeSigner } from "./signer.mjs";

const payer = StrKey.encodeContract(Buffer.alloc(32, 3));
const other = StrKey.encodeContract(Buffer.alloc(32, 4));
const gAccount = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 5));
const pass = "Test SDF Network ; September 2015";

function fixture() {
  const calls = [];
  return { calls, bridge: {
    assertPayerEntry(entry, address) {
      calls.push(["check", entry, address]);
      assert.equal(entry.account, address);
    },
    async authorizeEntry(...args) { calls.push(["authorize", ...args]); return args[0]; },
    async signAuthEntry(...args) { calls.push(["wallet", ...args]); return { signedAuthEntry: "fixture" }; }
  } };
}

test("constructs the official exact client for a contract payer", () => {
  const { bridge, calls } = fixture();
  const signer = makeSigner(payer, bridge);
  assert.equal(signer.address, payer);
  assert.ok(new ExactStellarScheme(signer) instanceof ExactStellarScheme);
  assert.deepEqual(calls, []);
  for (const address of [null, "", gAccount, payer.slice(0, -1)]) {
    assert.throws(() => makeSigner(address, bridge));
  }
  for (const method of ["assertPayerEntry", "authorizeEntry", "signAuthEntry"]) {
    assert.throws(() => makeSigner(payer, { ...bridge, [method]: null }));
  }
});

test("validates the entry's payer and preserves all authorization arguments", async () => {
  const { bridge, calls } = fixture();
  const adapter = makeSigner(payer, bridge);
  const entry = { account: payer };
  const hookSigner = async () => { throw new Error("must not call fixture signer"); };
  assert.strictEqual(await adapter.authorizeEntry(entry, hookSigner, 1234, pass), entry);
  assert.deepEqual(calls, [["check", entry, payer], ["authorize", entry, hookSigner, 1234, pass]]);
  calls.length = 0;
  await assert.rejects(adapter.authorizeEntry({ account: other }, hookSigner, 1234, pass));
  assert.equal(calls.some(([kind]) => kind === "authorize"), false);
});

test("wrong passphrase or invalid expiration never reaches the bridge", async () => {
  const { bridge, calls } = fixture();
  const adapter = makeSigner(payer, bridge);
  const entry = { account: payer };
  for (const [ledger, network] of [[0, pass], [-1, pass], [1.25, pass], [Infinity, pass], [2 ** 32, pass],
    ["12", pass], [Number.MAX_SAFE_INTEGER + 1, pass], [100, "Public Global Stellar Network ; September 2015"]]) {
    await assert.rejects(adapter.authorizeEntry(entry, {}, ledger, network));
  }
  await assert.rejects(adapter.authorizeEntry(entry, {}, 123, pass, other));
  for (const opts of [{ networkPassphrase: "wrong" }, { networkPassphrase: pass, address: other }]) {
    await assert.rejects(adapter.signAuthEntry("offline description", opts));
  }
  assert.deepEqual(calls, []);
});

test("an asynchronous payer assertion completes before authorization", async () => {
  const { bridge, calls } = fixture();
  bridge.assertPayerEntry = async () => { await Promise.resolve(); throw new Error("wrong entry"); };
  const adapter = makeSigner(payer, bridge);
  await assert.rejects(adapter.authorizeEntry({ account: other }, {}, 100, pass), /wrong entry/);
  assert.deepEqual(calls, []);
});

test("wallet callback returns the injected bridge result without signing locally", async () => {
  const { bridge, calls } = fixture();
  const options = { networkPassphrase: pass };
  const result = await makeSigner(payer, bridge).signAuthEntry("offline description", options);
  assert.deepEqual(result, { signedAuthEntry: "fixture" });
  assert.deepEqual(calls, [["wallet", "offline description", options]]);
});


test("SDK address-only wallet options stay pinned to Testnet", async () => {
  const { bridge, calls } = fixture();
  await makeSigner(payer, bridge).signAuthEntry("offline description", { address: payer });
  assert.deepEqual(calls, [["wallet", "offline description", { address: payer, networkPassphrase: pass }]]);
});
