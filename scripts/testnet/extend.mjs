// Keep the deployed demo state live for reviewers: extend the TTL of the code,
// instances and rule state a payment touches. Free Testnet XLM pays the rent.
//   node scripts/testnet/extend.mjs [days]
import { Operation } from "@stellar/stellar-sdk";
import {
  budget, invokeOp, loadKeys, mustSucceed, ONE, readEvidence, scv, server, simulate, submit, USDC, xdr,
} from "./lib.mjs";
import { signAgentEntry } from "./account.mjs";

const days = Number(process.argv[2] ?? 45);
const extendTo = days * 17_280;
const { contracts, payees } = readEvidence("contracts.json");
const { deployer, agent } = loadKeys(["deployer", "agent"]);

const keys = new Map();
for (const account of [contracts.smartAccount.id, contracts.x402Account.id]) {
  const op = auth => invokeOp(USDC, "transfer",
    [scv.address(account), scv.address(payees.merchantB), scv.i128(ONE)], auth);
  const recorded = mustSucceed(await simulate(deployer.publicKey(), op()), "record");
  const auth = [await signAgentEntry(recorded.result.auth[0], agent)];
  const enforced = mustSucceed(await simulate(deployer.publicKey(), op(auth)), "footprint");
  const { footprint } = enforced.transactionData.build().resources;
  for (const k of [...footprint.readOnly, ...footprint.readWrite]) {
    const persistent = k.type === "contractCode" ||
      (k.type === "contractData" && k.value.durability.name === "persistent");
    if (persistent) keys.set(k.toXdr("base64"), k);
  }
}

const data = new xdr.SorobanTransactionData({
  ext: xdr.SorobanTransactionDataExt.v0(),
  resources: new xdr.SorobanResources({
    footprint: new xdr.LedgerFootprint({ readOnly: [...keys.values()], readWrite: [] }),
    instructions: 0, diskReadBytes: 0, writeBytes: 0,
  }),
  resourceFee: 0n,
});
const op = Operation.extendFootprintTtl({ extendTo });
const { TransactionBuilder, Account, BASE_FEE, Networks } = await import("@stellar/stellar-sdk");
const source = await server.getAccount(deployer.publicKey());
const draft = new TransactionBuilder(new Account(source.accountId(), source.sequenceNumber()),
  { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(op).setSorobanData(data).setTimeout(60).build();
const sim = mustSucceed(await server.simulateTransaction(draft), "extend");
console.log(`extending ${keys.size} entries by up to ${days} days for about ${Number(sim.minResourceFee) / 1e7} XLM`);
const done = await submit(deployer, op, budget(sim));
console.log(`extended: ${done.hash}`);
