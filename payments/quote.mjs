import { StrKey } from "@stellar/stellar-sdk";

const TESTNET_USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const I128_MAX = "170141183460469231731687303715884105727";

function isAmount(value) {
  return typeof value === "string" &&
    value.length <= I128_MAX.length && /^[1-9][0-9]*$/.test(value) &&
    (value.length < I128_MAX.length || value <= I128_MAX);
}

function isPayee(value) {
  return typeof value === "string" &&
    (StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value));
}

// Bind the offered requirements to the merchant and price selected by the caller.
// The enclosing v2 challenge carries the resource URL, not a requirements object.
export function checkQuote(requirements, expected) {
  if (requirements?.scheme !== "exact" || requirements.network !== "stellar:testnet" ||
      requirements.asset !== TESTNET_USDC) {
    throw new Error("expected an exact Stellar Testnet USDC offer");
  }
  if (!isPayee(expected?.payTo) || requirements.payTo !== expected.payTo) {
    throw new Error("unexpected payment destination");
  }
  if (!isAmount(expected.amount) || requirements.amount !== expected.amount) {
    throw new Error("unexpected payment amount");
  }
}

// A v2 challenge binds its resource alongside, not inside, the accepted requirements.
export function checkResource(resource, requestedUrl) {
  if (typeof requestedUrl !== "string" || resource?.url !== requestedUrl) {
    throw new Error("unexpected payment resource");
  }
  const url = new URL(requestedUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error("expected an HTTP resource without credentials or a fragment");
  }
}
