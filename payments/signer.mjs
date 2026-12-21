import { StrKey } from "@stellar/stellar-sdk";

const TESTNET = "Test SDF Network ; September 2015";

export function makeSigner(address, bridge) {
  if (typeof address !== "string" || !StrKey.isValidContract(address)) {
    throw new TypeError("a contract account payer is required");
  }
  if (typeof bridge?.assertPayerEntry !== "function" ||
      typeof bridge.authorizeEntry !== "function" || typeof bridge.signAuthEntry !== "function") {
    throw new TypeError("missing signer bridge");
  }
  return {
    address,
    async signAuthEntry(entry, opts) {
      if ((opts?.networkPassphrase !== undefined && opts.networkPassphrase !== TESTNET) ||
          (opts?.address !== undefined && opts.address !== address)) {
        throw new Error("invalid signer options");
      }
      // The released SDK may pass only {address}; never leave the network to a wallet default.
      return bridge.signAuthEntry(entry, { ...opts, networkPassphrase: TESTNET });
    },
    async authorizeEntry(entry, signer, until, network, forAddress) {
      if (network !== TESTNET || !Number.isSafeInteger(until) || until <= 0 || until > 0xffffffff ||
          (forAddress !== undefined && forAddress !== address)) {
        throw new RangeError("invalid authorization request");
      }
      // The predicate verifies the entry itself; the SDK callback need not expose an address.
      if (await bridge.assertPayerEntry(entry, address) === false) {
        throw new Error("entry is not authorized for this payer");
      }
      return bridge.authorizeEntry(entry, signer, until, network);
    }
  };
}
