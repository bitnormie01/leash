import assert from "node:assert/strict";
import test from "node:test";
import { Address, contract, Horizon, Networks, nativeToScVal, rpc, StrKey, xdr } from "@stellar/stellar-sdk";
import { decodePaymentResponseHeader } from "@x402/core/http";
import { KNOWN_AUTH_DIGEST_SCHEMES } from "smart-account-kit";
import { wireAccountBridge } from "./stellar-bridge.mjs";
import { bindOperatorPayer, prepareOperatorMerchant } from "./operator.mjs";
import { makeSigner } from "./signer.mjs";

// Encoded public IDs only. No keypair, signature, secret or transaction is generated.
const C = n => StrKey.encodeContract(Buffer.alloc(32, n));
const G = n => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const c = {
  payer: C(3), agentPublicKey: G(4), verifier: C(5), usdcRuleId: 8,
  walletWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  networkPassphrase: Networks.TESTNET, url: "https://merchant.example/report",
  facilitatorUrl: "https://facilitator.example/v2",
  requirements: { scheme: "exact", network: "stellar:testnet", payTo: G(1),
    asset: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    amount: "10000000", maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } }
};
const localSigner = {
  signer: { tag: "External", values: [c.verifier, StrKey.decodeEd25519PublicKey(c.agentPublicKey)] },
  signAuthDigest() { assert.fail("fixture must never sign"); }
};
const noSign = () => assert.fail("generic signing is not part of a C-wallet payment");
const address = s => Address.fromString(s).toScAddress();
function entry({ payer = c.payer, from = c.payer, to = c.requirements.payTo,
  asset = c.requirements.asset, amount = c.requirements.amount, method = "transfer",
  children = [], v2 = false, amountType = "i128", sourceAccount = false } = {}) {
  const addr = new xdr.SorobanAddressCredentials({ address: address(payer), nonce: 7n,
    signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
  const call = new xdr.InvokeContractArgs({ contractAddress: address(asset), functionName: method,
    args: [nativeToScVal(from, {type:"address"}), nativeToScVal(to, {type:"address"}),
      nativeToScVal(amount, {type:amountType})] });
  return new xdr.SorobanAuthorizationEntry({
    credentials: sourceAccount ? xdr.SorobanCredentials.sorobanCredentialsSourceAccount() :
      v2 ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(addr) : xdr.SorobanCredentials.sorobanCredentialsAddress(addr),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: children })
  });
}
function recording() {
  const calls = [];
  return { calls, signFn(encoded, signers, options) {
    // String overload is the published boundary between SDK copies. Return the
    // original unsigned data, not a reusable authorization.
    assert.equal(typeof encoded, "string");
    calls.push({ signers, options });
    return xdr.SorobanAuthorizationEntry.fromXdr(encoded, "base64").toXdr("base64");
  }};
}

test("direct unsigned transfer crosses the kit boundary with exactly the agent rule and expiry", async () => {
  for (const v2 of [false, true]) {
    const r = recording();
    const original = entry({v2});
    const signer = makeSigner(c.payer, wireAccountBridge(c, localSigner, r.signFn));
    const result = await signer.authorizeEntry(original, noSign, 121, Networks.TESTNET);
    assert.notStrictEqual(result, original);
    assert.ok(result instanceof xdr.SorobanAuthorizationEntry);
    assert.equal(result.toXdr("base64") === original.toXdr("base64"), true);
    assert.equal(r.calls.length, 1);
    assert.deepEqual(r.calls[0].options, { contextRuleIds: [8], expiration: 121,
      networkPassphrase: Networks.TESTNET, authDigestScheme: KNOWN_AUTH_DIGEST_SCHEMES[c.walletWasmHash] });
    assert.strictEqual(r.calls[0].signers[0], localSigner);
    assert.equal(r.calls[0].signers.length, 1);
    await assert.rejects(signer.authorizeEntry(original, noSign, 121, Networks.TESTNET));
    assert.equal(r.calls.length, 1);
  }
});

test("mismatched transfer, credentials, or network never reach the non-signing recorder", async () => {
  const r = recording(), bridge = wireAccountBridge(c, localSigner, r.signFn);
  for (const opts of [{ payer:C(6) }, { from:C(6) }, { to:G(6) }, { asset:C(6) },
    { amount:"2" }, { amountType:"u128" }, { method:"approve" },
    { sourceAccount:true }, { children:[entry().rootInvocation] }]) {
    await assert.rejects(bridge.authorizeEntry(entry(opts), noSign, 121, Networks.TESTNET));
  }
  await assert.rejects(bridge.authorizeEntry(entry(), noSign, 0, Networks.TESTNET));
  await assert.rejects(bridge.authorizeEntry(entry(), noSign, 121, "not Testnet"));
  await assert.rejects(bridge.signAuthEntry("unbound input", {}));
  assert.equal(r.calls.length, 0);
});

test("requires a known code hash, restricted rule and matching external signer identity", () => {
  const r = recording();
  for (const change of [{walletWasmHash:"00".repeat(32)}, {usdcRuleId:-1},
    {networkPassphrase:"not Testnet"}, {agentPublicKey:G(8)}, {verifier:C(8)}])
    assert.throws(() => wireAccountBridge({...c,...change},localSigner,r.signFn));
  assert.equal(r.calls.length, 0);
});

test("released exact client, account bridge and merchant do one offline challenge/verify/settle/release", async t => {
  const events = [], r = recording();
  // Replace only ledger access/assembly. The released ExactStellarScheme and
  // AssembledTransaction.signAuthEntries still select and call the real bridge.
  t.mock.method(rpc.Server.prototype, "getLatestLedger", async () => ({sequence:100}));
  t.mock.method(Horizon.Server.prototype, "ledgers", () => ({
    limit(){return this;}, order(){return this;}, async call(){return {records:[]};}
  }));
  t.mock.method(contract.AssembledTransaction, "build", async opts => {
    assert.equal(opts.contractId,c.requirements.asset);
    assert.equal(opts.method,"transfer");
    const auth = [entry()];
    const tx = new contract.AssembledTransaction({...opts, server:{}});
    tx.simulation = {result:{}};
    tx.built = {operations:[{auth}], toXdr:()=>"offline-fixture-not-a-transaction"};
    // The recorder did not sign: this fixture only models the post-simulation
    // transaction shell. It cannot be used as a hosted facilitator receipt.
    tx.simulate = async () => { assert.equal(r.calls.length,1); auth.length=0; };
    return tx;
  });
  const facFetch = async (url, init) => {
    assert.equal(init.redirect,"error");
    assert.equal(url.startsWith(c.facilitatorUrl+"/"),true);
    const op=url.slice(c.facilitatorUrl.length+1);
    if (op==="supported") return Response.json({kinds:[{x402Version:2,scheme:"exact",
      network:"stellar:testnet",extra:{areFeesSponsored:true}}],extensions:[],signers:{}});
    const body=JSON.parse(init.body);
    assert.deepEqual(body.paymentRequirements,c.requirements);
    assert.equal(body.paymentPayload.payload.transaction,"offline-fixture-not-a-transaction");
    events.push(op);
    if (op==="verify") return Response.json({isValid:true,payer:c.payer});
    assert.equal(op,"settle");
    return Response.json({success:true,network:"stellar:testnet",transaction:"offline-receipt"});
  };
  const merchant=await prepareOperatorMerchant(c,()=>{events.push("content");return "report";},facFetch);
  const pay=bindOperatorPayer(c,localSigner,{
    fetch: (url,init)=>{const req=new Request(url,init);
      events.push(req.headers.has("PAYMENT-SIGNATURE")?"retry":"challenge"); return merchant(req);},
    signFn(...args){events.push("payload");return r.signFn(...args);}
  });
  const res=await pay();
  assert.equal(res.status,200); assert.equal(await res.text(),"report");
  assert.equal(decodePaymentResponseHeader(res.headers.get("PAYMENT-RESPONSE")).transaction,"offline-receipt");
  assert.deepEqual(events,["challenge","payload","retry","verify","settle","content"]);
  assert.equal(r.calls[0].options.expiration,112);
  await assert.rejects(pay()); assert.equal(events.length,6);
});
