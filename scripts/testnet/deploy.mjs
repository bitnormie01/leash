// Deploy a fresh disposable Leash account on Stellar Testnet and record it.
//   stellar contract build --locked --package merchant-policy --profile release
//   node scripts/testnet/deploy.mjs
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scvSortedMap, StrKey } from "@stellar/stellar-sdk";
import {
  ACCOUNT_WASM_HASH, Address, AGENT_RULE, CAP_A, CAP_B, CAP_GLOBAL, ED25519_VERIFIER,
  ED25519_VERIFIER_WASM_HASH, friendbot, invokeOp, loadKeys, mustSucceed, now, ONE, Operation,
  OWNER_RULE, PERIOD_LEDGERS, ROOT, RPC_URL, scv, scValToNative, send, sendClassic, simulate,
  SPENDING_POLICY, SPENDING_POLICY_WASM_HASH, submit, budget, USDC, USDC_ASSET, view, wasmHashOf,
  writeEvidence, xdr,
} from "./lib.mjs";
import { externalSigner, signOwnerEntry } from "./account.mjs";

const keys = loadKeys(["deployer", "owner", "agent", "merchantA", "merchantB", "unlisted"], { create: true });
const { deployer, owner, agent, merchantA, merchantB, unlisted } = keys;
const txs = [];
const note = (step, r) => {
  txs.push({ step, tx: r.hash, ledger: r.ledger, ...(r.feeBumped ? { feeBumped: true } : {}) });
  console.log(`${step}: ${r.hash}`);
  return r;
};

const wasm = readFileSync(resolve(ROOT, "target/wasm32v1-none/release/merchant_policy.wasm"));
const merchantWasmHash = createHash("sha256").update(wasm).digest("hex");

// Official releases must be what they claim before anything is built on them.
for (const [id, hash] of [[SPENDING_POLICY, SPENDING_POLICY_WASM_HASH], [ED25519_VERIFIER, ED25519_VERIFIER_WASM_HASH]]) {
  if (await wasmHashOf(id) !== hash) throw Error(`${id} does not run the released code`);
}

console.log("funding disposable Testnet accounts from Friendbot");
for (const k of [deployer, merchantA, merchantB, unlisted]) await friendbot(k.publicKey());

// Every payee can hold USDC, so a later refusal can only come from policy.
for (const k of [merchantA, merchantB, unlisted]) {
  await sendClassic(k, [Operation.changeTrust({ asset: USDC_ASSET })]);
}
// Test USDC comes from the Testnet order book, paid in Friendbot XLM.
note("acquire test USDC", await sendClassic(deployer, [
  Operation.changeTrust({ asset: USDC_ASSET }),
  Operation.pathPaymentStrictReceive({ sendAsset: USDC_ASSET.constructor.native(), sendMax: "500",
    destination: deployer.publicKey(), destAsset: USDC_ASSET, destAmount: "20" }),
]));

note("upload merchant policy", await send(deployer, Operation.uploadContractWasm({ wasm }), "upload"));

async function create(step, wasmHash, constructorArgs) {
  const op = Operation.createCustomContract({ address: Address.fromString(deployer.publicKey()),
    wasmHash: Buffer.from(wasmHash, "hex"), salt: randomBytes(32), constructorArgs });
  const r = note(step, await send(deployer, op, step));
  return scValToNative(r.result.returnValue);
}
const merchantPolicy = await create("deploy merchant policy", merchantWasmHash, []);

const merchantEntry = caps => new xdr.ScMapEntry({ key: scv.address(merchantPolicy), val: scv.struct({
  merchants: scv.vec(caps.map(([who, cap]) => scv.vec([scv.address(who.publicKey()), scv.i128(cap)]))) }) });

/** An account with the owner's Default rule, then the agent's USDC-only rule. */
async function createAccount(label, policies, usdc) {
  const account = await create(`deploy ${label}`, ACCOUNT_WASM_HASH,
    [scv.vec([externalSigner(owner)]), scv.struct({})]);
  const ruleArgs = [
    scv.vec([scv.symbol("CallContract"), scv.address(USDC)]), scv.string("agent"), xdr.ScVal.scvVoid(),
    scv.vec([externalSigner(agent)]), policies,
  ];
  const recorded = mustSucceed(await simulate(deployer.publicKey(), invokeOp(account, "add_context_rule", ruleArgs)), "record");
  const ownerAuth = await signOwnerEntry(recorded.result.auth[0], owner, OWNER_RULE);
  const addRule = invokeOp(account, "add_context_rule", ruleArgs, [ownerAuth]);
  const enforced = mustSucceed(await simulate(deployer.publicKey(), addRule), "add_context_rule");
  const ruleTx = note(`add ${label} agent rule`, await submit(deployer, addRule, budget(enforced)));
  note(`fund ${label} with ${usdc} USDC`, await send(deployer, invokeOp(USDC, "transfer",
    [scv.address(deployer.publicKey()), scv.address(account), scv.i128(usdc * ONE)]), "fund"));
  return { account, ruleTx };
}

// The budget account: both policies must approve every debit.
const policies = scvSortedMap([
  new xdr.ScMapEntry({ key: scv.address(SPENDING_POLICY),
    val: scv.struct({ period_ledgers: scv.u32(PERIOD_LEDGERS), spending_limit: scv.i128(CAP_GLOBAL) }) }),
  merchantEntry([[merchantA, CAP_A], [merchantB, CAP_B]]),
]);
const { account, ruleTx } = await createAccount("budget account", policies, 15n);
// The x402 account: the merchant policy alone. The released x402 verifier rejects
// any contract event besides the transfer, and the stock spending limit emits one.
const { account: x402Account } = await createAccount("x402 account",
  scvSortedMap([merchantEntry([[merchantB, CAP_B]])]), 3n);

// Read back from the network; the record's "rpc" side never copies the intent.
const gAddress = signer => StrKey.encodeEd25519PublicKey(Buffer.from(signer[2]));
const count = await view(account, "get_context_rules_count");
if (count !== 2) throw Error(`expected exactly two rules, found ${count}`);
const [ownerRule, agentRule] = await Promise.all([OWNER_RULE, AGENT_RULE]
  .map(id => view(account, "get_context_rule", [scv.u32(id)])));
if (ownerRule.context_type[0] !== "Default" || agentRule.context_type[0] !== "CallContract" ||
    ownerRule.signers.length !== 1 || agentRule.signers.length !== 1) throw Error("unexpected rule shape");

const facts = (token, payer, accountWasmHash, ownerSigner, agentSigner, target, attached) => ({
  network: "stellar:testnet", token, payer, accountWasmHash,
  globalPolicy: SPENDING_POLICY, merchantPolicy,
  ownerRule: { id: OWNER_RULE, scope: "Default", signer: ownerSigner },
  agentRules: [{ id: AGENT_RULE, scope: "CallContract", target, signer: agentSigner, policies: attached }],
});
writeEvidence("deployment.json", {
  kind: "deploy", provenance: "operator-observation", reviewedAt: now(), source: RPC_URL,
  // Policies are a map on chain, so list the intended two in its key order.
  expected: facts(USDC, account, ACCOUNT_WASM_HASH, owner.publicKey(), agent.publicKey(), USDC,
    Object.keys(scValToNative(policies))),
  tx: ruleTx.hash,
  rpc: {
    ...facts(USDC, account, await wasmHashOf(account), gAddress(ownerRule.signers[0]),
      gAddress(agentRule.signers[0]), agentRule.context_type[1], agentRule.policies),
    outcome: "SUCCESS", tx: ruleTx.hash, ledger: ruleTx.ledger,
  },
});
writeEvidence("contracts.json", {
  network: "stellar:testnet", recordedAt: now(),
  contracts: {
    smartAccount: { id: account, wasmHash: await wasmHashOf(account), source: "OpenZeppelin v0.8.0 stock account" },
    x402Account: { id: x402Account, wasmHash: await wasmHashOf(x402Account), source: "OpenZeppelin v0.8.0 stock account" },
    merchantPolicy: { id: merchantPolicy, wasmHash: await wasmHashOf(merchantPolicy), source: "this repository" },
    spendingPolicy: { id: SPENDING_POLICY, wasmHash: SPENDING_POLICY_WASM_HASH, source: "OpenZeppelin v0.8.0, published instance" },
    ed25519Verifier: { id: ED25519_VERIFIER, wasmHash: ED25519_VERIFIER_WASM_HASH, source: "OpenZeppelin, published instance" },
    usdc: { id: USDC, source: "Circle Testnet USDC Stellar Asset Contract" },
  },
  payees: { merchantA: merchantA.publicKey(), merchantB: merchantB.publicKey(), unlisted: unlisted.publicKey() },
  setup: txs,
});
console.log(`budget account ${account}\nx402 account ${x402Account}\nmerchant policy ${merchantPolicy}`);
