// Re-check the committed Testnet evidence against the public network. No key, no
// funds, nothing is submitted.
//   npm run verify:testnet
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  ACCOUNT_WASM_HASH, AGENT_RULE, contractErrors, HORIZON_URL, readEvidence, ROOT, scv, server,
  SPENDING_POLICY, transferOf, USDC, view, wasmHashOf, xdr,
} from "./lib.mjs";

let failures = 0;
const check = (ok, text) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failures++;
  return ok;
};
async function step(title, body) {
  console.log(`\n${title}`);
  try { await body(); }
  catch (error) { check(false, error.message); }
}
async function horizon(hash) {
  const res = await fetch(`${HORIZON_URL}/transactions/${hash}`);
  if (!res.ok) throw Error(`Horizon returned ${res.status} for ${hash} (Testnet may have been reset)`);
  return res.json();
}
const explorer = hash => `https://stellar.expert/explorer/testnet/tx/${hash}`;

const { contracts } = readEvidence("contracts.json");
const merchantPolicy = contracts.merchantPolicy.id;

await step("Deployed code", async () => {
  for (const [name, c] of Object.entries(contracts)) {
    if (c.wasmHash) check(await wasmHashOf(c.id) === c.wasmHash, `${name} ${c.id} runs ${c.wasmHash.slice(0, 16)}…`);
  }
  check(contracts.smartAccount.wasmHash === ACCOUNT_WASM_HASH, "accounts run the released OpenZeppelin v0.8.0 code");
  const local = resolve(ROOT, "target/wasm32v1-none/release/merchant_policy.wasm");
  if (existsSync(local)) {
    check(createHash("sha256").update(readFileSync(local)).digest("hex") === contracts.merchantPolicy.wasmHash,
      "your local merchant_policy.wasm is byte-for-byte the deployed one");
  } else {
    console.log("skip local build comparison (run the stellar contract build command in the README first)");
  }
});

await step("Agent rules on chain", async () => {
  for (const [name, policies] of [["smartAccount", [SPENDING_POLICY, merchantPolicy]], ["x402Account", [merchantPolicy]]]) {
    const account = contracts[name].id;
    check(await view(account, "get_context_rules_count") === 2, `${name}: exactly two rules (owner and agent)`);
    const rule = await view(account, "get_context_rule", [scv.u32(AGENT_RULE)]);
    check(rule.context_type[0] === "CallContract" && rule.context_type[1] === USDC, `${name}: agent may only call Testnet USDC`);
    check(isDeepStrictEqual([...rule.policies].sort(), [...policies].sort()), `${name}: agent rule policies are ${policies.length === 2 ? "spending limit + merchant" : "merchant"}`);
  }
});

async function receipt(record, successful, label) {
  const tx = await horizon(record.rpc.tx);
  check(tx.successful === successful && tx.ledger === record.rpc.ledger,
    `${label}: ${successful ? "SUCCESS" : "FAILED"} in ledger ${tx.ledger}`);
  const call = transferOf(xdr.TransactionEnvelope.fromXdr(tx.envelope_xdr, "base64"));
  check(isDeepStrictEqual(call, record.quote),
    `${label}: transfer of ${Number(call.amount) / 1e7} USDC from ${call.payer.slice(0, 6)}… to ${call.payTo.slice(0, 6)}…`);
  console.log(`     ${explorer(record.rpc.tx)}`);
}

await step("Deployment", async () => {
  const record = readEvidence("deployment.json");
  const tx = await horizon(record.tx);
  check(tx.successful && tx.ledger === record.rpc.ledger, `agent rule added in ledger ${tx.ledger}`);
});

await step("Allowed payment", () => receipt(readEvidence("direct.json"), true, "merchant A"));

const numbers = { NotAllowed: 5, MerchantCap: 6, SpendingLimitExceeded: 3221 };
for (const file of ["unknown-merchant.json", "merchant-cap.json", "global-limit.json"]) {
  const record = readEvidence(file);
  await step(`Refused payment: ${record.purpose}`, async () => {
    await receipt(record, false, record.purpose);
    check(isDeepStrictEqual(record.before, record.after), "balances and both spending meters did not move");
    const got = await server.getTransaction(record.rpc.tx);
    if (got.status === "NOT_FOUND") {
      console.log(`     RPC no longer keeps this transaction's diagnostics; recorded error: ${record.error.code}`);
    } else {
      check(contractErrors(got.diagnosticEventsXdr, record.error.policy).includes(numbers[record.error.code]),
        `${record.error.policyType} itself raised ${record.error.code} (#${numbers[record.error.code]})`);
    }
  });
}

await step("x402 payment", async () => {
  for (const [file, label] of [["x402-hosted.json", "hosted facilitator"], ["x402-self-run.json", "self-run facilitator"]]) {
    if (!existsSync(resolve(ROOT, "evidence/testnet", file))) {
      console.log(`     no ${label} settlement is claimed`);
      continue;
    }
    const record = readEvidence(file);
    await receipt(record, true, `${label} (${record.facilitator})`);
  }
  for (const r of readEvidence("x402-refusals.json")) {
    console.log(`     recorded refusal: ${r.facilitator}${r.selfRun ? " (self-run)" : ""} -> ${r.verify.invalidReason}`);
  }
});

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll Testnet checks passed.");
process.exitCode = failures ? 1 : 0;
