import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { x402ResourceServer } from "@x402/core/server";
import { ExactStellarScheme as ExactServer } from "@x402/stellar/exact/server";
import { makeExactClient, payResource } from "./exact.mjs";
import { checkQuote, checkResource } from "./quote.mjs";
import { makeResource } from "./resource.mjs";
import { wireAccountBridge } from "./stellar-bridge.mjs";

function httpsEndpoint(raw) {
  const u = new URL(raw);
  if (typeof raw !== "string" || u.protocol !== "https:" || u.username || u.password || u.hash) {
    throw Error("an operator-selected HTTPS endpoint is required");
  }
  return u;
}

// Only a gated operator calls this factory with its local configured signer.
// Each returned pay() is single-use, including on timeout. No environment,
// private file, wallet or network is touched by importing this module.
export function bindOperatorPayer(config, localSigner, {fetch = globalThis.fetch, signFn} = {}) {
  const url = config.url;
  httpsEndpoint(url); checkResource({url},url);
  const expected = structuredClone(config.requirements);
  const bridge = wireAccountBridge(config,localSigner,signFn);
  const client = makeExactClient(config.payer,bridge);
  let used = false;
  return async function pay() {
    if (used) throw Error("operator payment attempt already used");
    used = true;
    return payResource(url, expected, {fetch, createPayload(challenge,selected) {
      if (!isDeepStrictEqual(selected,expected) || selected.extra?.areFeesSponsored !== true) {
        throw Error("expected the exact operator-approved sponsored requirements");
      }
      return client.createPaymentPayload(challenge);
    }});
  };
}

// The operator, not the resource caller, selects the facilitator base HTTPS
// URL after confirming /supported and fees. Unlike a redirect-following HTTP
// transport, this thin adapter never forwards a paid payload to another URL.
function pinnedFacilitator(raw, fetch) {
  const base = httpsEndpoint(raw);
  if (base.search) throw Error("facilitator URL must not contain a query");
  const prefix = base.href.replace(/\/$/,"");
  async function request(op, paymentPayload, paymentRequirements) {
    const url = prefix + "/" + op;
    const options = {method:"GET", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(30_000)};
    if (op !== "supported") Object.assign(options,{
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({x402Version:2,paymentPayload,paymentRequirements})
    });
    const r = await fetch(url, options);
    if (!r.ok || r.redirected || (r.url && r.url !== url)) throw Error("facilitator request failed");
    return r.json();
  }
  return {getSupported:()=>request("supported"), verify:(p,q)=>request("verify",p,q),
    settle:(p,q)=>request("settle",p,q)};
}

// Separate merchant entry point: this side receives *no* signer and performs
// exactly one verify and settle inside the successful paid retry. Initialization
// contacts only the operator-named facilitator for public capabilities.
export async function prepareOperatorMerchant(config, content, fetch = globalThis.fetch) {
  const url = config.url, offer = structuredClone(config.requirements);
  httpsEndpoint(url); checkResource({url},url); checkQuote(offer,offer);
  if (typeof content !== "function") throw Error("protected resource callback required");
  const scheme = new ExactServer();
  const server = new x402ResourceServer(pinnedFacilitator(config.facilitatorUrl,fetch)).register(offer.network,scheme);
  await server.initialize();
  const kind = server.getSupportedKind(2,offer.network,offer.scheme);
  if (kind?.extra?.areFeesSponsored !== true) throw Error("facilitator does not advertise sponsored exact Testnet payments");
  const requirements = await scheme.enhancePaymentRequirements(offer,kind,[]);
  if (!isDeepStrictEqual(requirements,offer)) throw Error("configured offer differs from facilitator requirements");
  return makeResource({url,requirements,content,
    verify:(p,q)=>server.verifyPayment(p,q), settle:(p,q)=>server.settlePayment(p,q)
  });
}

// Operator-only invocation from a trusted, gated application:
// const serve = await prepareOperatorMerchant(publicConfig, content);
// mount serve on the configured HTTPS GET route; then on the separate payer:
// const pay = bindOperatorPayer(publicConfig, localAgentSigner); await pay();
// No CLI flags, file paths or environment variables accept keys. The runnable
// CLI is strictly the unsigned, no-network self-test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || process.argv[2] !== "--self-test") {
    console.error("Usage: node payments/operator.mjs --self-test"); process.exitCode=2;
  } else {
    const path=fileURLToPath(new URL("./stellar-bridge.test.mjs",import.meta.url));
    const run=spawnSync(process.execPath,["--test",path],{stdio:"inherit"});
    process.exitCode=run.status ?? 1;
  }
}
