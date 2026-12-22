// One allowed payment, then three payments the account must refuse, on Testnet.
//   node scripts/testnet/pay.mjs
// Each refusal is submitted anyway, so it lands on the ledger as a FAILED transaction.
import { existsSync } from "node:fs";
import {
  CAP_A, invokeOp, loadKeys, mustSucceed, now, ONE, readEvidence, RPC_URL, scv, simulate, submit,
  budget, server, SPENDING_POLICY, transferOf, contractErrors, USDC, writeEvidence, xdr, evidencePath,
} from "./lib.mjs";
import { signAgentEntry, state } from "./account.mjs";

const { contracts, payees } = readEvidence("contracts.json");
const account = contracts.smartAccount.id, merchantPolicy = contracts.merchantPolicy.id;
const { deployer, agent } = loadKeys(["deployer", "agent"]);

const transfer = (payee, amount, auth) => invokeOp(USDC, "transfer",
  [scv.address(account), scv.address(payee), scv.i128(amount)], auth);

/** Recording simulation, agent signature, then simulation with __check_auth enforced. */
async function prepare(payee, amount) {
  const recorded = mustSucceed(await simulate(deployer.publicKey(), transfer(payee, amount)), "record");
  const auth = [await signAgentEntry(recorded.result.auth[0], agent)];
  const enforced = await simulate(deployer.publicKey(), transfer(payee, amount, auth));
  return { recorded, auth, enforced };
}

const quote = (payTo, amount) => ({
  network: "stellar:testnet", payer: account, token: USDC, payTo, amount: String(amount) });
const common = kind => ({ kind, provenance: "operator-observation", reviewedAt: now(), source: RPC_URL });

// Allowed: merchant A, up to its whole cap. Skipped when this account already has
// its receipt, so a run that stopped part way can be repeated.
const done = existsSync(evidencePath("direct.json")) && readEvidence("direct.json").quote.payer === account;
if (!done) {
  const before = await state(account, merchantPolicy, payees.merchantA);
  if (before.globalSpent !== "0") throw Error("this account already spent; deploy a fresh one");
  const ok = await prepare(payees.merchantA, CAP_A);
  const paid = await submit(deployer, transfer(payees.merchantA, CAP_A, ok.auth),
    budget(mustSucceed(ok.enforced, "allowed payment")), { auth: ok.auth });
  writeEvidence("direct.json", { ...common("direct"), quote: quote(payees.merchantA, CAP_A),
    rpc: { ...transferOf((await server.getTransaction(paid.hash)).envelopeXdr),
      outcome: "SUCCESS", tx: paid.hash, ledger: paid.ledger } });
  console.log(`allowed A 6: ${paid.hash}`);
}

// A refused payment has no successful simulation of its own, so it borrows the
// footprint and budget of an allowed one and adds its own recipient's entries.
function refusalBudget(template, recorded) {
  const a = template.transactionData.build(), b = recorded.transactionData.build();
  const key = k => k.toXdr("base64");
  const unique = keys => [...new Map(keys.map(k => [key(k), k])).values()];
  const readWrite = unique([...a.resources.footprint.readWrite, ...b.resources.footprint.readWrite]);
  const written = new Set(readWrite.map(key));
  const readOnly = unique([...a.resources.footprint.readOnly, ...b.resources.footprint.readOnly])
    .filter(k => !written.has(key(k)));
  return new xdr.SorobanTransactionData({
    ext: xdr.SorobanTransactionDataExt.v0(),
    resources: new xdr.SorobanResources({
      footprint: new xdr.LedgerFootprint({ readOnly, readWrite }),
      instructions: Math.ceil(a.resources.instructions * 1.3),
      diskReadBytes: a.resources.diskReadBytes + 2_000,
      writeBytes: a.resources.writeBytes + 2_000,
    }),
    resourceFee: BigInt(template.minResourceFee) * 2n,
  });
}

const refusals = [
  { file: "unknown-merchant.json", purpose: "unknownMerchant", payee: payees.unlisted, amount: ONE,
    listed: false, policy: merchantPolicy, policyType: "MerchantLimits", code: "NotAllowed", number: 5 },
  { file: "merchant-cap.json", purpose: "merchantCap", payee: payees.merchantA, amount: ONE,
    listed: true, policy: merchantPolicy, policyType: "MerchantLimits", code: "MerchantCap", number: 6 },
  { file: "global-limit.json", purpose: "globalBudget", payee: payees.merchantB, amount: 5n * ONE,
    listed: true, policy: SPENDING_POLICY, policyType: "SpendingLimit", code: "SpendingLimitExceeded", number: 3221 },
];

for (const r of refusals) {
  const meters = () => state(account, merchantPolicy, r.payee, { listed: r.listed });
  const was = await meters();
  const template = mustSucceed((await prepare(payees.merchantB, ONE)).enforced, "template");
  const bad = await prepare(r.payee, r.amount);
  if (!contractErrors(bad.enforced.events, r.policy).includes(r.number)) {
    throw Error(`${r.purpose}: expected contract error ${r.number}, got ${bad.enforced.error ?? "success"}`);
  }
  const failed = await submit(deployer, transfer(r.payee, r.amount, bad.auth),
    refusalBudget(template, bad.recorded), { auth: bad.auth, expect: "FAILED" });
  const got = await server.getTransaction(failed.hash);
  if (!contractErrors(got.diagnosticEventsXdr, r.policy).includes(r.number)) {
    throw Error(`${r.purpose}: ${failed.hash} failed without the policy's diagnostic; do not record it`);
  }
  const error = { policy: r.policy, policyType: r.policyType, code: r.code };
  writeEvidence(r.file, {
    ...common("refusal"), purpose: r.purpose, mode: "ledger", quote: quote(r.payee, r.amount),
    error, before: was, after: await meters(), tx: failed.hash, ledger: failed.ledger,
    rpc: { ...transferOf(got.envelopeXdr), error, outcome: "FAILED", tx: failed.hash, ledger: failed.ledger },
  });
  console.log(`refused ${r.purpose}: ${failed.hash}`);
}
