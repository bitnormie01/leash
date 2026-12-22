// Shared Testnet plumbing for the operator scripts and the keyless verifier.
// Testnet only: the passphrase and endpoints are constants, not options.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Account, Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, rpc,
  scValToNative, scvSortedMap, Transaction, TransactionBuilder, xdr,
} from "@stellar/stellar-sdk";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const PASSPHRASE = Networks.TESTNET;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const server = new rpc.Server(RPC_URL);

export const USDC_ASSET = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
export const USDC = USDC_ASSET.contractId(PASSPHRASE);

// Released OpenZeppelin v0.8.0 code and instances, as published in
// stellar/smart-account-kit docs/deployments-stellar-accounts-0.8-2026-10-25.md.
export const ACCOUNT_WASM_HASH = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
export const SPENDING_POLICY = "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5";
export const SPENDING_POLICY_WASM_HASH = "9bc17db0a804d6c82231a268c43bac1413650ea92cac0022e0d0a3b66ddc8189";
export const ED25519_VERIFIER = "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4";
export const ED25519_VERIFIER_WASM_HASH = "60e8798db610bdaf3370d39ebda56ee1dc2c15ce1c3a9e28b528bfa24a06b477";

export const PERIOD_LEDGERS = 17_280;
export const OWNER_RULE = 0;
export const AGENT_RULE = 1;
// USDC has 7 decimals: cap A = 6, cap B = 8, both together = 10, as in the local demo.
export const CAP_A = 60_000_000n;
export const CAP_B = 80_000_000n;
export const CAP_GLOBAL = 100_000_000n;
export const ONE = 10_000_000n;

// The envelope fee field is 32-bit; a fee bump's is 64-bit.
const U32_MAX = 4_294_967_295n;
const INCLUSION_FEE = "100000";

export const scv = {
  address: a => Address.fromString(a).toScVal(),
  u32: n => xdr.ScVal.scvU32(n),
  i128: n => xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: n >> 64n, lo: n & 0xffff_ffff_ffff_ffffn })),
  symbol: s => xdr.ScVal.scvSymbol(s),
  string: s => xdr.ScVal.scvString(s),
  bytes: b => xdr.ScVal.scvBytes(b),
  vec: items => xdr.ScVal.scvVec(items),
  struct: fields => scvSortedMap(Object.entries(fields)
    .map(([k, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val }))),
};

export const invokeOp = (contract, method, args = [], auth) => Operation.invokeContractFunction(
  { contract, function: method, args, ...(auth ? { auth } : {}) });

async function txBuilder(publicKey) {
  const account = await server.getAccount(publicKey);
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE }).setTimeout(120);
}

export async function simulate(source, operation) {
  const tx = (await txBuilder(source)).addOperation(operation).build();
  return server.simulateTransaction(tx);
}

export function mustSucceed(sim, what) {
  if (!rpc.Api.isSimulationSuccess(sim)) throw Error(`${what}: simulation failed: ${sim.error}`);
  return sim;
}

/** Read-only contract call. Needs no key and no funded account. */
export async function view(contract, method, args = []) {
  const source = new Account(Keypair.random().publicKey(), "0");
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(invokeOp(contract, method, args)).setTimeout(60).build();
  const sim = mustSucceed(await server.simulateTransaction(tx), `${method} view`);
  return scValToNative(sim.result.retval);
}

export async function waitFor(hash, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const got = await server.getTransaction(hash);
    if (got.status !== "NOT_FOUND") return got;
    await new Promise(r => setTimeout(r, 1500));
  }
  throw Error(`transaction ${hash} not seen; look it up before retrying`);
}

/**
 * Sign and submit one Soroban operation with an explicit resource budget. When
 * the resource fee does not fit the 32-bit envelope fee, the inner transaction
 * carries it in sorobanData with fee 0 and a fee bump pays for it.
 */
export async function submit(source, operation, sorobanData, { expect = "SUCCESS", auth } = {}) {
  const resourceFee = BigInt(sorobanData.resourceFee);
  const builder = await txBuilder(source.publicKey());
  const draft = builder.addOperation(operation).build();
  const envelope = draft.toEnvelope();
  const bumped = resourceFee + BigInt(INCLUSION_FEE) > U32_MAX;
  envelope.value.tx.fee = bumped ? 0 : Number(resourceFee + BigInt(INCLUSION_FEE));
  envelope.value.tx.ext = xdr.TransactionExt.sorobanData(sorobanData);
  if (auth) envelope.value.tx.operations[0].body.value.auth = auth;
  let tx = new Transaction(envelope.toXdr("base64"), PASSPHRASE);
  tx.sign(source);
  if (bumped) {
    tx = TransactionBuilder.buildFeeBumpTransaction(source, INCLUSION_FEE, tx, PASSPHRASE);
    tx.sign(source);
  }
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") {
    throw Error(`send returned ${sent.status}: ${sent.errorResult?.result?.type ?? "no result"}`);
  }
  const done = await waitFor(sent.hash);
  if (done.status !== expect) throw Error(`transaction ${sent.hash} is ${done.status}, expected ${expect}`);
  return { hash: sent.hash, ledger: done.ledger, feeBumped: bumped, resourceFee, result: done };
}

/** Simulation result -> resource budget, with headroom on the refundable fee. */
export function budget(sim) {
  const data = sim.transactionData.build();
  return new xdr.SorobanTransactionData({
    ext: data.ext, resources: data.resources,
    resourceFee: BigInt(sim.minResourceFee) * 105n / 100n + 10_000n,
  });
}

/** Simulate, then submit. For operations the source account alone authorizes. */
export async function send(source, operation, what) {
  const sim = mustSucceed(await simulate(source.publicKey(), operation), what);
  return submit(source, operation, budget(sim), { auth: sim.result?.auth });
}

/** Classic (non-Soroban) operation. */
export async function sendClassic(source, operations) {
  const builder = await txBuilder(source.publicKey());
  for (const op of operations) builder.addOperation(op);
  const tx = builder.build();
  tx.sign(source);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw Error(`send returned ${sent.status}`);
  const done = await waitFor(sent.hash);
  if (done.status !== "SUCCESS") throw Error(`classic transaction ${sent.hash} ${done.status}`);
  return { hash: sent.hash, ledger: done.ledger };
}

export async function friendbot(publicKey) {
  if (await server.getAccount(publicKey).catch(() => null)) return; // already funded
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw Error(`friendbot returned ${res.status}`);
}

/** WASM hash of the code a deployed contract instance runs. */
export async function wasmHashOf(contractId) {
  const entry = await server.getContractInstance(contractId);
  return Buffer.from(entry.executable.wasmHash.toBytes()).toString("hex");
}

// Disposable Testnet keys live only in a git-ignored folder and are never printed.
const KEY_FILE = resolve(ROOT, "artifacts/private/testnet-keys.json");
export function loadKeys(names, { create = false } = {}) {
  const stored = existsSync(KEY_FILE) ? JSON.parse(readFileSync(KEY_FILE, "utf8")) : {};
  const missing = names.filter(n => !stored[n]);
  if (missing.length) {
    if (!create) throw Error("no disposable keys; run scripts/testnet/deploy.mjs first");
    for (const n of missing) stored[n] = Keypair.random().secret();
    mkdirSync(dirname(KEY_FILE), { recursive: true });
    writeFileSync(KEY_FILE, JSON.stringify(stored, null, 2), { mode: 0o600 });
  }
  return Object.fromEntries(names.map(n => [n, Keypair.fromSecret(stored[n])]));
}

export const evidencePath = name => resolve(ROOT, "evidence/testnet", name);
export function writeEvidence(name, record) {
  mkdirSync(evidencePath("."), { recursive: true });
  writeFileSync(evidencePath(name), JSON.stringify(record, null, 2) + "\n");
}
export const readEvidence = name => JSON.parse(readFileSync(evidencePath(name), "utf8"));
export const now = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

export { Address, Contract, Keypair, Operation, rpc, scValToNative, xdr };

/** The SEP-41 transfer a transaction envelope actually asked for. */
export function transferOf(envelope) {
  const tx = envelope.type === "envelopeTypeTxFeeBump"
    ? envelope.value.tx.innerTx.value.tx : envelope.value.tx;
  const call = tx.operations[0].body.value.hostFunction.invokeContract;
  const [from, to, amount] = call.args.map(scValToNative);
  if (call.functionName.toString() !== "transfer") throw Error("not a transfer");
  return {
    network: "stellar:testnet", token: Address.fromScAddress(call.contractAddress).toString(),
    payer: from, payTo: to, amount: String(amount),
  };
}

/** Contract errors the given contract raised inside a failed transaction. */
export function contractErrors(diagnostics, contractId) {
  const want = Address.fromString(contractId).toBuffer();
  return (diagnostics ?? []).flatMap(({ event }) => {
    if (!event.contractId) return [];
    const id = Buffer.from(event.contractId.toBytes?.() ?? event.contractId);
    const [topic, error] = event.body.value.topics;
    if (!id.equals(want) || topic?.type !== "scvSymbol" || scValToNative(topic) !== "error") return [];
    const native = scValToNative(error);
    return native.type === "contract" ? [native.code] : [];
  });
}
