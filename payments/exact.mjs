import { isDeepStrictEqual } from "node:util";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { isPaymentRequiredV2, isPaymentPayloadV2 } from "@x402/core/schemas";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { checkQuote, checkResource } from "./quote.mjs";
import { makeSigner } from "./signer.mjs";

// A gated operator may inject c => client.createPaymentPayload(c) into payResource.
// Construction does not access a signer, wallet, RPC or fetch implementation.
export function makeExactClient(address, bridge) {
  return new x402Client().register("stellar:testnet", new ExactStellarScheme(makeSigner(address, bridge)));
}

function checkTransportUrl(response, url) {
  // Native fetch rejects all redirects under redirect:"error"; also check injected transports.
  if (response.redirected || (response.url && response.url !== url)) throw Error("unexpected resource redirect");
}

export async function payResource(url, expected, { fetch, createPayload }) {
  checkResource({ url }, url);
  if (typeof fetch !== "function" || typeof createPayload !== "function") throw Error("payment transport required");
  const options = { method: "GET", redirect: "error", cache: "no-store" };
  const first = await fetch(url, options);
  checkTransportUrl(first, url);
  if (first.status !== 402) throw Error("expected a payment challenge");
  const header = first.headers.get("PAYMENT-REQUIRED");
  if (!header) throw Error("missing payment challenge");
  let challenge;
  try { challenge = decodePaymentRequiredHeader(header); }
  catch { throw Error("malformed payment challenge"); }
  if (!isPaymentRequiredV2(challenge)) throw Error("expected x402 v2 payment requirements");
  checkResource(challenge.resource, url);
  const matches = challenge.accepts.filter(offer => {
    try { checkQuote(offer, expected); return true; }
    catch { return false; }
  });
  if (matches.length !== 1) throw Error("expected exactly one matching offer");
  const [selected] = matches;
  const payment = await createPayload({ ...challenge, accepts: [selected] }, selected);
  if (!isPaymentPayloadV2(payment) || !isDeepStrictEqual(payment.accepted, selected)) {
    throw Error("payload does not match the selected offer");
  }
  checkResource(payment.resource, url);
  const paid = await fetch(url, { ...options, headers: { "PAYMENT-SIGNATURE": encodePaymentSignatureHeader(payment) } });
  checkTransportUrl(paid, url);
  return paid; // No automatic retry, even after lost responses or ambiguous settlement.
}
