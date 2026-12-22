// Pay a protected HTTPS resource from the smart account with x402 v2, then check
// the settlement on the ledger. Needs openssl for a localhost certificate.
//   node scripts/testnet/x402.mjs               a hosted facilitator (X402_FACILITATOR_URL)
//   node scripts/testnet/x402.mjs --self-run    the released @x402/stellar facilitator, run here
// Add --budget-account to pay from the two-policy account instead; released x402
// verifiers refuse that, and the refusal is recorded.
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { x402Facilitator } from "@x402/core/facilitator";
import { decodePaymentResponseHeader } from "@x402/core/http";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme as ExactFacilitator } from "@x402/stellar/exact/facilitator";
import { Ed25519Signer } from "smart-account-kit";
import {
  ACCOUNT_WASM_HASH, AGENT_RULE, ED25519_VERIFIER, friendbot, loadKeys, now, ONE, PASSPHRASE, readEvidence,
  ROOT, RPC_URL, server, transferOf, USDC, waitFor, writeEvidence, evidencePath,
} from "./lib.mjs";
import { bindOperatorPayer, prepareOperatorMerchant } from "../../payments/operator.mjs";

const PORT = 8443;
const url = `https://localhost:${PORT}/report`;
const selfRun = process.argv.includes("--self-run");
const facilitatorUrl = selfRun ? "https://localhost:8444"
  : process.env.X402_FACILITATOR_URL ?? "https://www.x402.org/facilitator";
const tls = resolve(ROOT, "artifacts/private/tls");

// Node reads extra CA certificates only at start-up, so run the payment in a child.
if (!process.env.LEASH_X402_CHILD) {
  mkdirSync(tls, { recursive: true });
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
    "-keyout", resolve(tls, "key.pem"), "-out", resolve(tls, "cert.pem"), "-subj", "/CN=localhost",
    "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit",
    env: { ...process.env, LEASH_X402_CHILD: "1", NODE_EXTRA_CA_CERTS: resolve(tls, "cert.pem") } });
  process.exit(child.status ?? 1);
}

const { contracts, payees } = readEvidence("contracts.json");
const { agent } = loadKeys(["agent"]);
const budgetAccount = process.argv.includes("--budget-account");
const payer = (budgetAccount ? contracts.smartAccount : contracts.x402Account).id;
const config = {
  url, facilitatorUrl, payer, walletWasmHash: ACCOUNT_WASM_HASH,
  usdcRuleId: AGENT_RULE, networkPassphrase: PASSPHRASE, verifier: ED25519_VERIFIER,
  agentPublicKey: agent.publicKey(),
  requirements: { scheme: "exact", network: "stellar:testnet", payTo: payees.merchantB, asset: USDC,
    amount: String(ONE), maxTimeoutSeconds: 60, extra: { areFeesSponsored: true } },
};

// Public hosted facilitators cap the fee they will sponsor (0.005 XLM by
// default), below what a smart-account payment costs at current Testnet rent.
// The self-run one is the same released code with a higher cap.
let local;
if (selfRun) {
  const { facilitator: key } = loadKeys(["facilitator"], { create: true });
  await friendbot(key.publicKey());
  const facilitator = new x402Facilitator().register("stellar:testnet", new ExactFacilitator(
    [createEd25519Signer(key.secret(), "stellar:testnet")],
    { areFeesSponsored: true, maxTransactionFeeStroops: 2_000_000_000 }));
  local = createServer({ key: readFileSync(resolve(tls, "key.pem")), cert: readFileSync(resolve(tls, "cert.pem")) },
    async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
      const reply = req.url === "/supported" ? facilitator.getSupported()
        : await facilitator[req.url === "/verify" ? "verify" : "settle"](body.paymentPayload, body.paymentRequirements);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply));
    });
  await new Promise(ready => local.listen(8444, ready));
}

// Observe what the facilitator answered; nothing signed is kept.
const seen = {};
async function observedFetch(target, options) {
  const res = await fetch(target, options);
  const op = String(target).split("/").pop();
  if (op === "verify" || op === "settle") {
    seen[op] = await res.clone().json().catch(() => ({ httpStatus: res.status }));
    console.log(op, res.status, JSON.stringify(seen[op]));
  }
  return res;
}

const merchant = await prepareOperatorMerchant(config, () => "Leash paid report\n", observedFetch);
const https = createServer({ key: readFileSync(resolve(tls, "key.pem")), cert: readFileSync(resolve(tls, "cert.pem")) },
  async (req, res) => {
    const out = await merchant(new Request(`https://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
await new Promise(ready => https.listen(PORT, ready));

try {
  const statuses = [];
  const pay = bindOperatorPayer(config, Ed25519Signer.fromSecret(agent.secret(), ED25519_VERIFIER), {
    async fetch(target, options) {
      const res = await fetch(target, options);
      statuses.push(res.status);
      return res;
    },
  });
  const paid = await pay();
  console.log("resource statuses", statuses.join(" -> "));
  const receipt = paid.headers.get("PAYMENT-RESPONSE");
  if (!paid.ok || !receipt) {
    if (seen.verify?.isValid === false) {
      const file = "x402-refusals.json";
      const kept = (existsSync(evidencePath(file)) ? readEvidence(file) : [])
        .filter(r => r.facilitator !== facilitatorUrl || r.payer !== payer);
      writeEvidence(file, [...kept, { facilitator: facilitatorUrl, selfRun, network: "stellar:testnet", payer,
        agentRulePolicies: budgetAccount ? ["spending-limit", "merchant"] : ["merchant"],
        observedAt: now(), resourceStatuses: statuses, verify: seen.verify, settled: false }]);
    }
    throw Error(`not paid: HTTP ${paid.status}`);
  }
  const { transaction } = decodePaymentResponseHeader(receipt);
  const onChain = await waitFor(transaction);
  if (onChain.status !== "SUCCESS") throw Error(`settlement ${transaction} is ${onChain.status}`);
  writeEvidence(selfRun ? "x402-self-run.json" : "x402-hosted.json", {
    kind: selfRun ? "selfhosted" : "hosted", provenance: "operator-observation", reviewedAt: now(), source: RPC_URL,
    resource: url, facilitator: facilitatorUrl, prepaymentStatus: statuses[0],
    quote: { network: "stellar:testnet", payer: config.payer, token: USDC, payTo: payees.merchantB, amount: String(ONE) },
    verify: { valid: seen.verify?.isValid === true },
    settle: { success: seen.settle?.success === true, tx: seen.settle?.transaction },
    paidHttpStatus: paid.status,
    rpc: { ...transferOf(onChain.envelopeXdr), outcome: onChain.status, tx: transaction, ledger: onChain.ledger },
  });
  console.log(`settled by ${facilitatorUrl}: ${transaction}`);
} finally {
  https.close();
  local?.close();
}
