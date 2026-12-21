import assert from "node:assert/strict";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { checkQuote, checkResource } from "./quote.mjs";

const merchant = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const contract = StrKey.encodeContract(Buffer.alloc(32, 2));
const asset = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const offer = { scheme: "exact", network: "stellar:testnet", asset, payTo: merchant, amount: "10000000" };
const expected = { payTo: merchant, amount: "10000000" };

test("exact testnet USDC at the agreed price, to a G or C merchant", () => {
  for (const payTo of [merchant, contract]) {
    assert.equal(checkQuote({ ...offer, payTo }, { ...expected, payTo }), undefined);
  }
});

test("reject mismatched scheme, network, token, recipient or price", () => {
  for (const change of [{ scheme: "upto" }, { network: "stellar:pubnet" },
    { asset: contract }, { payTo: contract }, { amount: "10000001" }]) {
    assert.throws(() => checkQuote({ ...offer, ...change }, expected));
  }
  for (const badExpected of [null, {}, { payTo: merchant }, { amount: "10000000" }]) {
    assert.throws(() => checkQuote(offer, badExpected));
  }
  assert.throws(() => checkQuote(null, expected));
});

test("well-formed positive i128 amounts only, even if the expectation agrees", () => {
  for (const amount of [null, undefined, "", "0", "-1", "+1", "01", "1e3", "1.0",
    " 1", "1\n", 1, "170141183460469231731687303715884105728"]) {
    assert.throws(() => checkQuote({ ...offer, amount }, { ...expected, amount }));
  }
  for (const amount of ["1", "170141183460469231731687303715884105727"]) {
    assert.doesNotThrow(() => checkQuote({ ...offer, amount }, { ...expected, amount }));
  }
});

test("malformed recipient cannot pass merely by matching local input", () => {
  for (const payTo of [undefined, "", "not-a-Stellar-address", merchant.toLowerCase(), merchant.slice(0, -1)]) {
    assert.throws(() => checkQuote({ ...offer, payTo }, { ...expected, payTo }));
  }
});

test("bind the exact resource from the challenge envelope without URL normalization", () => {
  const requested = "https://merchant.example/report?day=1";
  assert.doesNotThrow(() => checkResource({ url: requested }, requested));
  for (const url of [null, "https://merchant.example/report?day=2", "https://other.example/report?day=1",
    "https://merchant.example:443/report?day=1", requested + "#details"]) {
    assert.throws(() => checkResource({ url }, requested));
  }
  assert.throws(() => checkResource({}, undefined));
});
