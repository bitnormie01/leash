import { isDeepStrictEqual } from "node:util";
import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from "@x402/core/http";
import { isPaymentRequiredV2, isPaymentPayloadV2 } from "@x402/core/schemas";
import { checkQuote, checkResource } from "./quote.mjs";

const response = (status, body = null, headers = {}) =>
  new Response(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });

// The merchant configures one GET route and its quote at construction. Nothing in the
// request chooses the payee, price, verification/settlement callbacks or content.
export function makeResource({ url, requirements, verify, settle, content }) {
  checkResource({ url }, url);
  const offer = structuredClone(requirements);
  checkQuote(offer, { payTo: offer.payTo, amount: offer.amount });
  const challenge = { x402Version: 2, resource: { url }, accepts: [offer] };
  if (!isPaymentRequiredV2(challenge)) throw Error("invalid merchant requirements");
  if ([verify, settle, content].some(fn => typeof fn !== "function")) throw Error("merchant callbacks required");
  const required = encodePaymentRequiredHeader(challenge);
  const refusal = () => response(402, null, { "PAYMENT-REQUIRED": required });

  return async function merchant(request) {
    if (request.url !== url) return response(404);
    if (request.method !== "GET") return response(405);
    const header = request.headers.get("PAYMENT-SIGNATURE");
    if (!header) return refusal();
    let payment;
    try {
      payment = decodePaymentSignatureHeader(header);
      if (!isPaymentPayloadV2(payment) || !isDeepStrictEqual(payment.accepted, offer)) return refusal();
      checkResource(payment.resource, url);
    } catch { return refusal(); }

    try {
      // Give each request its own fixed quote. Neither callback receives the client as authority.
      const quote = structuredClone(offer);
      if ((await verify(payment, quote))?.isValid !== true) return refusal();
      const result = await settle(payment, quote);
      if (result?.success !== true || result.network !== quote.network ||
          typeof result.transaction !== "string" || result.transaction.trim() === "") return response(502);
      const receipt = encodePaymentResponseHeader(result);
      return response(200, await content(), { "PAYMENT-RESPONSE": receipt });
    } catch {
      // An exception may follow a completed settlement; do not retry it or leak its details.
      return response(502);
    }
  };
}
