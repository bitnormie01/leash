// Authorization and state reads for the deployed OpenZeppelin smart account.
import {
  computeEntryAuthDigest, Ed25519Signer, KNOWN_AUTH_DIGEST_SCHEMES, signAuthEntryWithSigners,
  signerToScVal,
} from "smart-account-kit";
import {
  ACCOUNT_WASM_HASH, ED25519_VERIFIER, PASSPHRASE, scv, server, SPENDING_POLICY, USDC, view, xdr,
  AGENT_RULE,
} from "./lib.mjs";

const SCHEME = KNOWN_AUTH_DIGEST_SCHEMES[ACCOUNT_WASM_HASH];

export const externalSigner = keypair => signerToScVal(
  { tag: "External", values: [ED25519_VERIFIER, keypair.rawPublicKey()] });

/** Sign a plain payment entry with the released smart-account signing path. */
export async function signAgentEntry(entry, agent) {
  const until = (await server.getLatestLedger()).sequence + 100;
  const signed = await signAuthEntryWithSigners(entry.toXdr("base64"),
    [Ed25519Signer.fromSecret(agent.secret(), ED25519_VERIFIER)],
    { networkPassphrase: PASSPHRASE, authDigestScheme: SCHEME, contextRuleIds: [AGENT_RULE], expiration: until });
  return xdr.SorobanAuthorizationEntry.fromXdr(signed, "base64");
}

/**
 * Sign an account-management entry under the owner's Default rule. The released
 * generic signer deliberately refuses these, so the payload is built here.
 */
export async function signOwnerEntry(entry, owner, ruleId) {
  const until = (await server.getLatestLedger()).sequence + 100;
  const { authDigest } = computeEntryAuthDigest(PASSPHRASE, entry, until, [ruleId], SCHEME);
  const signature = scv.struct({
    context_rule_ids: scv.vec([scv.u32(ruleId)]),
    signers: xdr.ScVal.scvMap([new xdr.ScMapEntry({
      key: externalSigner(owner), val: scv.bytes(owner.sign(authDigest)) })]),
  });
  const cred = entry.credentials;
  const current = cred.type === "sorobanCredentialsAddress" ? cred.address : cred.addressV2;
  const next = new xdr.SorobanAddressCredentials({
    address: current.address, nonce: current.nonce, signatureExpirationLedger: until, signature });
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials[cred.type](next), rootInvocation: entry.rootInvocation });
}

/** Balances and both meters, read by simulation. */
export async function state(account, merchantPolicy, payee, { listed = true } = {}) {
  const balance = async who => String(await view(USDC, "balance", [scv.address(who)]));
  const stock = await view(SPENDING_POLICY, "get_spending_limit_data", [scv.u32(AGENT_RULE), scv.address(account)]);
  // An unlisted payee has no meter at all (snapshot refuses it), recorded as 0.
  const merchantSpent = listed
    ? String((await view(merchantPolicy, "snapshot",
        [scv.address(account), scv.u32(AGENT_RULE), scv.address(payee)]))[1])
    : "0";
  return {
    payerBalance: await balance(account), payeeBalance: await balance(payee),
    globalSpent: String(stock.cached_total_spent), merchantSpent,
  };
}
