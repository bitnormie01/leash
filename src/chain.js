// Everything Leash does on Stellar Testnet. Runs unchanged in Node and in the browser.
import {
  Account, Address, Asset, BASE_FEE, buildAuthorizationEntryPreimage, hash, Keypair,
  Networks, Operation, rpc, scValToNative, SorobanDataBuilder, StrKey, TransactionBuilder, xdr,
} from '@stellar/stellar-sdk';
import { DEPLOYED } from './deployed.js';

export const PASSPHRASE = Networks.TESTNET;
export const RPC_URL = 'https://soroban-testnet.stellar.org';
export const server = new rpc.Server(RPC_URL);
export const USDC_ASSET = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');
export const USDC = USDC_ASSET.contractId(PASSPHRASE);
export const DAY = 17_280;
export const MAX_LIFETIME = 518_400;
export const FAULTS = {
  1: 'BadConfig', 2: 'AlreadyInstalled', 3: 'NotInstalled', 4: 'BadTransfer',
  5: 'PayeeNotAllowed', 6: 'PayeeCapExceeded', 7: 'BudgetExceeded',
};
// OpenZeppelin stellar-accounts 0.8.0 errors an agent can meet.
const ACCOUNT_FAULTS = { 3000: 'ContextRuleNotFound (leash revoked)', 3002: 'UnvalidatedContext (leash expired or wrong token)' };

const text = new TextEncoder();
const symbol = (s) => xdr.ScVal.scvSymbol(s);
const bytes = (b) => xdr.ScVal.scvBytes(b);
const u32 = (n) => xdr.ScVal.scvU32(n);
const vec = (items) => xdr.ScVal.scvVec(items);
const map = (entries) => xdr.ScVal.scvMap(entries.map(([key, val]) => new xdr.ScMapEntry({ key, val })));
export const address = (a) => Address.fromString(a).toScVal();
export const i128 = (n) => xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: n >> 64n, lo: n & 0xffff_ffff_ffff_ffffn }));

/** "1.5" -> 15000000n. USDC has seven decimals. */
export function toUnits(value) {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(String(value).trim());
  if (!match) throw Error(`not an amount: ${value}`);
  return BigInt(match[1]) * 10_000_000n + BigInt((match[2] ?? '').padEnd(7, '0'));
}
export function fromUnits(units) {
  const n = BigInt(units);
  const fraction = String(n % 10_000_000n).padStart(7, '0').replace(/0+$/, '');
  return `${n / 10_000_000n}${fraction ? `.${fraction}` : ''}`;
}

/** The name of the contract error inside a failed simulation or diagnostic text. */
export function faultName(message) {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(String(message))?.[1]);
  return FAULTS[code] ?? ACCOUNT_FAULTS[code] ?? null;
}

/** Error codes a contract raised inside a failed transaction. */
export function contractErrors(events, contractId = null) {
  const codes = [];
  for (const { event } of events ?? []) {
    if (!event.contractId) continue;
    const id = Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(event.contractId)).toString();
    const [topic, error] = event.body.value.topics;
    if ((contractId && id !== contractId) || topic?.type !== 'scvSymbol' || scValToNative(topic) !== 'error') continue;
    const native = scValToNative(error);
    if (native.type === 'contract') codes.push(native.code);
  }
  return codes;
}

// --- signers ---------------------------------------------------------------

/** An agent's Ed25519 key, as a signer of an account rule. */
export function ed25519Signer(keypair) {
  return {
    verifier: DEPLOYED.ed25519Verifier,
    keyData: keypair.rawPublicKey(),
    sign: async (digest) => keypair.sign(digest),
  };
}

export const signerScVal = (s) => vec([symbol('External'), address(s.verifier), bytes(s.keyData)]);

/**
 * The digest an OpenZeppelin 0.8.0 account asks its signers to sign. It binds
 * the account, the invocation, the expiry and the rule being used.
 */
export function authDigest(entry, until, ruleId) {
  const payload = hash(buildAuthorizationEntryPreimage(entry, until, PASSPHRASE).toXdr());
  const account = credentialsOf(entry).address;
  return hash(map([
    [symbol('account'), Address.fromScAddress(account).toScVal()],
    [symbol('context_rule_ids'), vec([u32(ruleId)])],
    [symbol('signature_payload'), bytes(payload)],
  ]).toXdr());
}

function credentialsOf(entry) {
  const c = entry.credentials;
  if (c.type === 'sorobanCredentialsAddress') return c.address;
  if (c.type === 'sorobanCredentialsAddressV2') return c.addressV2;
  throw Error(`unexpected credential type ${c.type}`);
}

/** The same authorization entry, signed by `signer` under one context rule. */
export async function signEntry(entry, signer, ruleId, until) {
  const current = credentialsOf(entry);
  const signature = await signer.sign(authDigest(entry, until, ruleId));
  const next = new xdr.SorobanAddressCredentials({
    address: current.address,
    nonce: current.nonce,
    signatureExpirationLedger: until,
    signature: map([
      [symbol('context_rule_ids'), vec([u32(ruleId)])],
      [symbol('signers'), map([[signerScVal(signer), bytes(signature)]])],
    ]),
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials[entry.credentials.type](next),
    rootInvocation: entry.rootInvocation,
  });
}

// --- transactions ----------------------------------------------------------

export const invoke = (contract, method, args = [], auth) =>
  Operation.invokeContractFunction({ contract, function: method, args, ...(auth ? { auth } : {}) });

async function builder(publicKey, fee = BASE_FEE) {
  return new TransactionBuilder(await server.getAccount(publicKey), { fee, networkPassphrase: PASSPHRASE })
    .setTimeout(120);
}

export async function simulate(source, operation) {
  return server.simulateTransaction((await builder(source)).addOperation(operation).build());
}

function mustSucceed(sim, what) {
  if (rpc.Api.isSimulationSuccess(sim)) return sim;
  const name = faultName(sim.error);
  throw Error(`${what} refused${name ? `: ${name}` : ''}\n${String(sim.error).split('\n')[0]}`);
}

export async function waitFor(txHash) {
  for (let i = 0; i < 60; i++) {
    const got = await server.getTransaction(txHash);
    if (got.status !== 'NOT_FOUND') return got;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw Error(`transaction ${txHash} not seen; look it up before retrying`);
}

export async function sendSigned(tx, expect = 'SUCCESS') {
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING') throw Error(`send returned ${sent.status}`);
  const done = await waitFor(sent.hash);
  if (done.status !== expect) throw Error(`transaction ${sent.hash} is ${done.status}, expected ${expect}`);
  return { hash: sent.hash, ledger: done.ledger, result: done };
}

/** Simulate, sign with the fee payer and submit. */
export async function send(payer, operation, what) {
  const tx = (await builder(payer.publicKey())).addOperation(operation).build();
  const sim = mustSucceed(await server.simulateTransaction(tx), what);
  const ready = rpc.assembleTransaction(tx, sim).build();
  ready.sign(payer);
  return sendSigned(ready);
}

/** A classic (non-contract) transaction. */
export async function sendClassic(source, operations) {
  const b = await builder(source.publicKey(), '1000');
  for (const op of operations) b.addOperation(op);
  const tx = b.build();
  tx.sign(source);
  return sendSigned(tx);
}

/**
 * Call a contract that needs the smart account's consent: record what must be
 * signed, have `signer` sign it, then simulate with the account's checks on.
 */
async function sendAsAccount(payer, account, signer, ruleId, contract, method, args) {
  const recorded = mustSucceed(await simulate(payer.publicKey(), invoke(contract, method, args)), method);
  const until = (await server.getLatestLedger()).sequence + 100;
  const auth = await Promise.all(recorded.result.auth.map((e) => signEntry(e, signer, ruleId, until)));
  const sent = await send(payer, invoke(contract, method, args, auth), method);
  return { ...sent, footprint: recorded.transactionData.build().resources.footprint };
}

/**
 * Ask the chain why it would refuse this transfer: simulate it signed, with the
 * account's checks on, and read the contract error. Null if it would succeed.
 */
export async function whyRefused({ account, ruleId, agentSecret }, to, units) {
  const agent = ed25519Signer(Keypair.fromSecret(agentSecret));
  const args = [address(account), address(to), i128(BigInt(units))];
  const run = (auth) => {
    const source = new Account(Keypair.random().publicKey(), '0');
    return server.simulateTransaction(new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
      .addOperation(invoke(USDC, 'transfer', args, auth)).setTimeout(60).build());
  };
  const recorded = await run();
  if (!rpc.Api.isSimulationSuccess(recorded)) return faultName(recorded.error) ?? String(recorded.error).split('\n')[0];
  const until = (await server.getLatestLedger()).sequence + 100;
  const enforced = await run([await signEntry(recorded.result.auth[0], agent, ruleId, until)]);
  if (rpc.Api.isSimulationSuccess(enforced)) return null;
  const raised = (enforced.events ?? []).flatMap((e) => contractErrors([e]));
  const name = raised.map((code) => FAULTS[code] ?? ACCOUNT_FAULTS[code]).find(Boolean);
  return name ?? faultName(enforced.error) ?? String(enforced.error).split('\n')[0];
}

/** Read-only contract call. Needs no key and no funded account. */
export async function view(contract, method, args = []) {
  const source = new Account(Keypair.random().publicKey(), '0');
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(invoke(contract, method, args)).setTimeout(60).build();
  const sim = mustSucceed(await server.simulateTransaction(tx), method);
  return scValToNative(sim.result.retval);
}

export async function friendbot(publicKey) {
  if (await server.getAccount(publicKey).catch(() => null)) return;
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw Error(`friendbot returned ${res.status}`);
}

/** A funded classic account that can receive Testnet USDC. */
export async function preparePayee(keypair = Keypair.random()) {
  await friendbot(keypair.publicKey());
  await sendClassic(keypair, [Operation.changeTrust({ asset: USDC_ASSET })]);
  return keypair;
}

// --- the leash -------------------------------------------------------------

/** A new OpenZeppelin smart account owned by `owner`. `payer` only pays fees. */
export async function createAccount(payer, owner) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const sent = await send(payer, Operation.createCustomContract({
    address: new Address(payer.publicKey()),
    wasmHash: Uint8Array.from(DEPLOYED.accountWasmHash.match(/../g), (h) => parseInt(h, 16)),
    salt,
    constructorArgs: [vec([signerScVal(owner)]), map([])],
  }), 'create account');
  return { account: scValToNative(sent.result.returnValue), hash: sent.hash };
}

/** Buy Testnet USDC on the order book with Friendbot XLM and move it to the account. */
export async function fund(payer, account, amount) {
  const value = fromUnits(toUnits(amount));
  await sendClassic(payer, [
    Operation.changeTrust({ asset: USDC_ASSET }),
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(), sendMax: '2000', destination: payer.publicKey(),
      destAsset: USDC_ASSET, destAmount: value,
    }),
  ]);
  return send(payer, invoke(USDC, 'transfer',
    [address(payer.publicKey()), address(account), i128(toUnits(value))]), 'fund account');
}

/** add_context_rule arguments: the agent may transfer `token`, only through the Leash policy. */
export function leashRuleArgs(agent, { budget, payees, expires }) {
  const params = map([
    [symbol('budget'), i128(toUnits(budget))],
    [symbol('payees'), vec(payees.map((p) => vec([address(p.to), i128(toUnits(p.cap))])))],
  ]);
  return [
    vec([symbol('CallContract'), address(USDC)]),
    xdr.ScVal.scvString(text.encode('leash')),
    u32(expires),
    vec([signerScVal(agent)]),
    map([[address(DEPLOYED.policy), params]]),
  ];
}

/** Give the agent key a leash on the account. The owner signs; rule 0 is the owner's. */
export async function createLeash(payer, account, owner, agent, { budget, payees, lifetime }) {
  if (!(lifetime > 0 && lifetime <= MAX_LIFETIME)) throw Error('a leash lasts at most 30 days');
  for (const p of payees) if (!StrKey.isValidEd25519PublicKey(p.to)) throw Error(`not a G... address: ${p.to}`);
  const expires = (await server.getLatestLedger()).sequence + lifetime;
  const sent = await sendAsAccount(payer, account, owner, 0, account, 'add_context_rule',
    leashRuleArgs(agent, { budget, payees, expires }));
  const rule = scValToNative(sent.result.returnValue);
  const rent = await prepayStorage(payer, account, sent.footprint, lifetime);
  return { ruleId: rule.id, expires, hash: sent.hash, rentHash: rent.hash };
}

/**
 * The account and USDC contracts top their records up to 30 days whenever they
 * are used, and whoever sends that transaction pays the rent. Left alone, the
 * agent's first payment would pay weeks of it. The owner pays it once, here.
 */
async function prepayStorage(payer, account, footprint, lifetime) {
  const own = [...footprint.readWrite, ...footprint.readOnly].filter((k) => k.type === 'contractData'
    && k.contractData.key.type !== 'scvLedgerKeyContractInstance'
    && k.contractData.durability.name === 'persistent'
    && Address.fromScAddress(k.contractData.contract).toString() === account);
  const balance = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(USDC).toScAddress(),
    key: vec([symbol('Balance'), address(account)]),
    durability: xdr.ContractDataDurability.persistent,
  }));
  const { entries } = await server.getLedgerEntries(...own, balance);
  const tx = (await builder(payer.publicKey()))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(entries.map((e) => e.key)).build())
    .addOperation(Operation.extendFootprintTtl({ extendTo: MAX_LIFETIME + lifetime + DAY }))
    .build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(payer);
  return sendSigned(ready);
}

/** Remove the agent's rule. Its key can sign nothing for this account afterwards. */
export function revokeLeash(payer, account, owner, ruleId) {
  if (ruleId === 0) throw Error('rule 0 is the owner rule');
  return sendAsAccount(payer, account, owner, 0, account, 'remove_context_rule', [u32(ruleId)]);
}

/** Limits and meters, or null once the leash has been revoked. */
export async function leashStatus(account, ruleId) {
  try {
    const leash = await view(DEPLOYED.policy, 'status', [address(account), u32(ruleId)]);
    const { sequence } = await server.getLatestLedger();
    return { ...leash, ledger: sequence, expired: sequence > leash.expires };
  } catch (error) {
    if (/NotInstalled/.test(error.message)) return null;
    throw error;
  }
}

export const usdcBalance = (who) => view(USDC, 'balance', [address(who)]);

/**
 * Transfers out of the account in the last day. The public RPC refuses long
 * event scans; an indexer would be needed for a full history.
 */
export async function payments(account) {
  const { sequence } = await server.getLatestLedger();
  const topics = [[symbol('transfer').toXdr('base64'), address(account).toXdr('base64'), '*', '*']];
  const filters = [{ type: 'contract', contractIds: [USDC], topics }];
  const found = [];
  let page = await server.getEvents({ startLedger: sequence - DAY, filters, limit: 100 });
  for (let i = 0; i < 4; i++) {
    found.push(...page.events);
    if (!page.cursor) break;
    const next = await server.getEvents({ cursor: page.cursor, filters, limit: 100 });
    if (!next.events.length && next.cursor === page.cursor) break;
    page = next;
  }
  return found.map((e) => {
    const value = scValToNative(e.value);
    return { to: scValToNative(e.topic[2]), amount: value?.amount ?? value, hash: e.txHash, at: e.ledgerClosedAt };
  });
}

export { Keypair };
