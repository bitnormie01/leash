import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Address, hash, Keypair, xdr } from '@stellar/stellar-sdk';
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from '@x402/core/http';
import {
  authDigest, ed25519Signer, faultName, fromUnits, leashRuleArgs, signEntry, toUnits, USDC,
} from '../src/chain.js';
import { DEPLOYED } from '../src/deployed.js';
import { derToCompact, softwarePasskey } from '../src/passkey.js';
import { startShop } from '../src/merchant.js';

const account = DEPLOYED.policy; // any contract address serves as the account here
const entry = () => new xdr.SorobanAuthorizationEntry({
  credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
    address: Address.fromString(account).toScAddress(), nonce: 7n, signatureExpirationLedger: 0,
    signature: xdr.ScVal.scvVoid(),
  })),
  rootInvocation: new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(USDC).toScAddress(), functionName: 'transfer', args: [],
    })),
    subInvocations: [],
  }),
});

test('amounts are exact', () => {
  assert.equal(toUnits('1.5'), 15_000_000n);
  assert.equal(fromUnits(toUnits('123.0000001')), '123.0000001');
  for (const bad of ['', '-1', '1.00000001', '1e3']) assert.throws(() => toUnits(bad), /not an amount/);
});

test('policy and account errors are named', () => {
  assert.equal(faultName('HostError: Error(Contract, #7)'), 'BudgetExceeded');
  assert.match(faultName('Error(Contract, #3000)'), /revoked/);
  assert.equal(faultName('Error(Auth, InvalidAction)'), null);
});

test('the agent signature covers the rule it claims', async () => {
  const key = Keypair.random();
  assert.notDeepEqual(authDigest(entry(), 100, 1), authDigest(entry(), 100, 2));
  const signed = await signEntry(entry(), ed25519Signer(key), 1, 100);
  const cred = signed.credentials.address;
  assert.equal(cred.signatureExpirationLedger, 100);
  const [, signers] = cred.signature.value;
  const signature = signers.val.value[0].val.value.toBytes();
  assert.ok(key.verify(authDigest(entry(), 100, 1), signature));
});

test('a passkey signature is low-S r||s over a WebAuthn assertion', async () => {
  const owner = await softwarePasskey();
  const digest = hash(Buffer.from('digest'));
  const [data, client, signature] = xdr.ScVal.fromXdr(await owner.sign(digest)).value.map((e) => e.val.value.toBytes());
  assert.equal(JSON.parse(Buffer.from(client)).challenge, Buffer.from(digest).toString('base64url'));
  assert.equal(signature.length, 64);
  const s = BigInt(`0x${Buffer.from(signature.slice(32)).toString('hex')}`);
  assert.ok(s <= 0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8n);
  const key = await crypto.subtle.importKey('raw', owner.keyData.slice(0, 65), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signed = Buffer.concat([Buffer.from(data), Buffer.from(hash(client))]);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, signed));
});

test('DER signatures are converted, bad ones refused', () => {
  const out = derToCompact(Uint8Array.from([0x30, 6, 2, 1, 5, 2, 1, 9]));
  assert.deepEqual([out.length, out[31], out[63]], [64, 5, 9]);
  assert.throws(() => derToCompact(Uint8Array.from([0x31, 0])), /bad DER/);
});

test('the leash rule is scoped to USDC and carries an expiry and the policy', () => {
  const agent = ed25519Signer(Keypair.random());
  const to = Keypair.random().publicKey();
  const [type, , expires, signers, policies] = leashRuleArgs(agent, { budget: '5', payees: [{ to, cap: '4' }], expires: 999 });
  assert.equal(Address.fromScVal(type.value[1]).toString(), USDC);
  assert.equal(expires.value, 999);
  assert.equal(signers.value.length, 1);
  assert.equal(Address.fromScVal(policies.value[0].key).toString(), DEPLOYED.policy);
});

test('the shop hands over goods only after settlement', async (t) => {
  let settled = false;
  const facilitator = {
    getSupported: async () => ({ kinds: [{ x402Version: 2, scheme: 'exact', network: 'stellar:testnet', extra: { areFeesSponsored: true } }], extensions: [], signers: {} }),
    verify: async () => ({ isValid: true }),
    settle: async () => ({ success: settled, errorReason: 'spent', transaction: settled ? 'abc' : '', network: 'stellar:testnet' }),
  };
  const shop = await startShop({
    payTo: Keypair.random().publicKey(), goods: { '/r': { price: '1', body: 'goods' } }, facilitator, port: 0,
  });
  t.after(() => shop.server.close());
  const first = await fetch(`${shop.base}/r`);
  assert.equal(first.status, 402);
  const [offer] = decodePaymentRequiredHeader(first.headers.get('PAYMENT-REQUIRED')).accepts;
  assert.deepEqual([offer.asset, offer.amount], [USDC, '10000000']);
  const headers = { 'PAYMENT-SIGNATURE': encodePaymentSignatureHeader(
    { x402Version: 2, accepted: offer, payload: { transaction: 'x' }, resource: { url: `${shop.base}/r` } }) };
  const refused = await fetch(`${shop.base}/r`, { headers });
  assert.deepEqual([refused.status, await refused.text()], [402, 'spent']);
  settled = true;
  assert.equal(await (await fetch(`${shop.base}/r`, { headers })).text(), 'goods');
});

test('the recorded run stayed inside its own limits', () => {
  const record = JSON.parse(readFileSync(new URL('../evidence/testnet.json', import.meta.url), 'utf8'));
  const total = record.purchases.reduce((sum, p) => sum + toUnits(p.amount), 0n);
  assert.ok(total <= toUnits(record.budget));
  assert.deepEqual(record.refusals.map((r) => r.error), ['PayeeNotAllowed', 'PayeeCapExceeded', 'BudgetExceeded']);
});
