import { Address, Networks, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { KNOWN_AUTH_DIGEST_SCHEMES, signAuthEntryWithSigners } from "smart-account-kit";
import { checkQuote } from "./quote.mjs";

const U32 = n => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
const stringAddress = addr => Address.fromScAddress(addr).toString();

function checkAgent(localSigner, verifier, publicKey) {
  const id = localSigner?.signer;
  if (!StrKey.isValidContract(verifier) || !StrKey.isValidEd25519PublicKey(publicKey) ||
      typeof localSigner?.signAuthDigest !== "function" || id?.tag !== "External" ||
      !Array.isArray(id.values) || id.values.length !== 2 || id.values[0] !== verifier ||
      !(id.values[1] instanceof Uint8Array) || id.values[1].length !== 32 ||
      StrKey.encodeEd25519PublicKey(id.values[1]) !== publicKey) {
    throw Error("the signer does not match the restricted agent rule");
  }
}

// One binding per operator-reviewed offer. Config is a verified local snapshot
// of the deployed account, agent's exact-token rule and merchant requirements;
// neither HTTP requests nor challenge fields select this signer or rule.
export function wireAccountBridge(config, localSigner, signFn = signAuthEntryWithSigners) {
  const {payer, walletWasmHash, usdcRuleId, networkPassphrase, verifier, agentPublicKey} = config;
  const quote = structuredClone(config.requirements);
  checkQuote(quote, quote);
  if (!StrKey.isValidContract(payer) || networkPassphrase !== Networks.TESTNET ||
      !U32(usdcRuleId) || typeof signFn !== "function" ||
      typeof walletWasmHash !== "string" || !Object.hasOwn(KNOWN_AUTH_DIGEST_SCHEMES, walletWasmHash)) {
    throw Error("invalid Testnet payer, agent rule or account build");
  }
  const authDigestScheme = KNOWN_AUTH_DIGEST_SCHEMES[walletWasmHash];
  checkAgent(localSigner, verifier, agentPublicKey);
  let used = false;

  function inspect(entry) {
    // The x402 caller owns this object's SDK class. Only canonical wire data
    // traverses the boundary; validation uses a fresh copy in the pinned SDK.
    const encoded = entry.toXdr("base64");
    const decoded = xdr.SorobanAuthorizationEntry.fromXdr(encoded, "base64");
    const {credentials, rootInvocation: root} = decoded;
    const cred = credentials.type === "sorobanCredentialsAddress" ? credentials.address :
      credentials.type === "sorobanCredentialsAddressV2" ? credentials.addressV2 : null;
    if (!cred || stringAddress(cred.address) !== payer || cred.signature.type !== "scvVoid") {
      throw Error("expected unsigned address credentials for the configured payer");
    }
    if (root.subInvocations.length !== 0 || root.function.type !== "sorobanAuthorizedFunctionTypeContractFn") {
      throw Error("expected a single direct token transfer");
    }
    const call = root.function.contractFn;
    const [from,to,amount] = call.args;
    if (stringAddress(call.contractAddress) !== quote.asset || call.functionName.toStringStrict() !== "transfer" ||
        call.args.length !== 3 || from.type !== "scvAddress" || to.type !== "scvAddress" ||
        amount.type !== "scvI128" || Address.fromScVal(from).toString() !== payer ||
        Address.fromScVal(to).toString() !== quote.payTo || scValToNative(amount) !== BigInt(quote.amount)) {
      throw Error("transfer does not match the local offer");
    }
    return {encoded: decoded.toXdr("base64"), storedExpiry: cred.signatureExpirationLedger};
  }
  return {
    assertPayerEntry(entry, expectedPayer) {
      if (expectedPayer !== payer) throw Error("unexpected payer");
      inspect(entry);
      return true;
    },
    async authorizeEntry(entry, _unusedWalletCallback, until, network) {
      if (used || network !== networkPassphrase || !U32(until) || until === 0) {
        throw Error("invalid or already used authorization request");
      }
      const {encoded, storedExpiry} = inspect(entry);
      if (storedExpiry !== 0 && storedExpiry !== until) throw Error("entry expiration mismatch");
      checkAgent(localSigner, verifier, agentPublicKey);
      used = true; // A thrown or indeterminate signing result is not safe to retry.
      const signed = await signFn(encoded, [localSigner], {
        networkPassphrase, expiration: until, authDigestScheme, contextRuleIds: [usdcRuleId]
      });
      if (typeof signed !== "string") throw Error("expected serialized account authorization");
      return entry.constructor.fromXdr(signed, "base64");
    },
    async signAuthEntry() {
      // The classic-wallet hook receives only a preimage, not a reviewable
      // token invocation. The scheme must use the account-aware hook above.
      throw Error("generic wallet signing is not supported");
    }
  };
}
