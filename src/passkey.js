// A WebAuthn passkey as the owner's signer, and a software stand-in for unattended runs.
import { hash, xdr } from '@stellar/stellar-sdk';
import { DEPLOYED } from './deployed.js';

const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const big = (b) => BigInt(`0x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`);
const word = (n) => Uint8Array.from(n.toString(16).padStart(64, '0').match(/../g), (h) => parseInt(h, 16));
export const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The verifier contract wants r||s with s in the lower half of the curve order. */
export function lowS(rs) {
  const s = big(rs.slice(32, 64));
  return Uint8Array.from([...rs.slice(0, 32), ...word(s > P256_ORDER / 2n ? P256_ORDER - s : s)]);
}

/** WebAuthn returns an ASN.1 DER signature: SEQUENCE { INTEGER r, INTEGER s }. */
export function derToCompact(der) {
  if (der[0] !== 0x30) throw Error('bad DER signature');
  let at = 2;
  const integer = () => {
    if (der[at] !== 0x02 || !der[at + 1]) throw Error('bad DER signature');
    const end = at + 2 + der[at + 1];
    const value = big(der.slice(at + 2, end));
    at = end;
    return word(value);
  };
  return lowS(Uint8Array.from([...integer(), ...integer()]));
}

function webauthnSigner(keyData, assert) {
  return {
    verifier: DEPLOYED.webauthnVerifier,
    keyData,
    async sign(digest) {
      const a = await assert(digest);
      const field = (key, value) => new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol(key), val: xdr.ScVal.scvBytes(value),
      });
      return xdr.ScVal.scvMap([
        field('authenticator_data', a.authenticatorData),
        field('client_data', a.clientDataJSON),
        field('signature', a.signature),
      ]).toXdr();
    },
  };
}

/** The stored form of a passkey is public: a P-256 point and a credential id. */
export function passkeyFrom(stored) {
  const id = unb64url(stored.id);
  return webauthnSigner(Uint8Array.from([...unb64url(stored.point), ...id]), async (challenge) => {
    const { response } = await navigator.credentials.get({ publicKey: {
      challenge, userVerification: 'required', allowCredentials: [{ type: 'public-key', id }],
    } });
    return {
      authenticatorData: new Uint8Array(response.authenticatorData),
      clientDataJSON: new Uint8Array(response.clientDataJSON),
      signature: derToCompact(new Uint8Array(response.signature)),
    };
  });
}

export async function registerPasskey() {
  const credential = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Leash (Testnet)' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'leash-owner', displayName: 'Leash owner (Testnet)' },
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
  } });
  // SubjectPublicKeyInfo for P-256 ends with the 65 byte uncompressed point.
  const point = new Uint8Array(credential.response.getPublicKey()).slice(-65);
  if (point[0] !== 4) throw Error('the authenticator did not return a P-256 key');
  return { id: b64url(credential.rawId), point: b64url(point) };
}

/**
 * A P-256 key held in memory that answers like a passkey, for scripts. The chain
 * cannot tell it from hardware, so it proves the signing path and nothing about
 * who holds the key.
 */
export async function softwarePasskey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const id = crypto.getRandomValues(new Uint8Array(16));
  const text = new TextEncoder();
  return webauthnSigner(Uint8Array.from([...point, ...id]), async (challenge) => {
    const authenticatorData = Uint8Array.from([...hash(text.encode('localhost')), 0x05, 0, 0, 0, 0]);
    const clientDataJSON = text.encode(JSON.stringify({
      type: 'webauthn.get', challenge: b64url(challenge), origin: 'http://localhost',
    }));
    const signed = Uint8Array.from([...authenticatorData, ...hash(clientDataJSON)]);
    const signature = lowS(new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, signed)));
    return { authenticatorData, clientDataJSON, signature };
  });
}
