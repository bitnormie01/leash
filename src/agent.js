// The agent's side: buy an x402 resource with the smart account, under the leash.
import { x402Client } from '@x402/core/client';
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, encodePaymentSignatureHeader } from '@x402/core/http';
import { ExactStellarScheme } from '@x402/stellar/exact/client';
import { ed25519Signer, fromUnits, Keypair, leashStatus, signEntry, USDC, whyRefused } from './chain.js';

/** What the x402 scheme needs to sign as a smart account under one rule. */
export function agentX402Signer({ account, ruleId, agentSecret }) {
  const agent = ed25519Signer(Keypair.fromSecret(agentSecret));
  return {
    address: account,
    signAuthEntry: async () => { throw Error('only account authorization entries are signed'); },
    authorizeEntry: (entry, _signer, until) => signEntry(entry, agent, ruleId, until),
  };
}

/**
 * GET `url`, paying if it answers 402. No limit is checked here on purpose: the
 * account and its policy decide, on chain, whether the signature pays.
 * Returns { paid, status, body, amount, payTo, transaction } or { refused }.
 */
export async function buy(url, leash, fetcher = fetch) {
  const first = await fetcher(url, { redirect: 'error' });
  if (first.status !== 402) return { paid: false, status: first.status, body: await first.text() };
  const challenge = decodePaymentRequiredHeader(first.headers.get('PAYMENT-REQUIRED') ?? '');
  const offer = challenge.accepts.find((a) => a.scheme === 'exact' && a.network === 'stellar:testnet' && a.asset === USDC);
  if (!offer) throw Error('the resource does not sell for Testnet USDC with x402');
  const price = { amount: fromUnits(offer.amount), payTo: offer.payTo };
  const client = new x402Client().register('stellar:testnet', new ExactStellarScheme(agentX402Signer(leash)));
  // The library's own cap (1 USD by default) lives in the agent's process. The leash is on chain.
  client.setSpendControls(false);
  let payment;
  try {
    payment = await client.createPaymentPayload({ ...challenge, accepts: [offer] });
  } catch (error) {
    // The signed payment is simulated with the account's checks on; this is the chain's answer.
    return { paid: false, ...price, refused: await whyRefused(leash, offer.payTo, offer.amount) ?? error.message.split('\n')[0] };
  }
  const paid = await fetcher(url, {
    redirect: 'error', headers: { 'PAYMENT-SIGNATURE': encodePaymentSignatureHeader(payment) },
  });
  const receipt = paid.headers.get('PAYMENT-RESPONSE');
  const body = await paid.text();
  if (!paid.ok || !receipt) return { paid: false, ...price, status: paid.status, refused: body || 'payment not accepted' };
  return { paid: true, status: paid.status, body, ...price, transaction: decodePaymentResponseHeader(receipt).transaction };
}

export async function status(leash) {
  const s = await leashStatus(leash.account, leash.ruleId);
  if (!s) return { revoked: true };
  return {
    budget: fromUnits(s.budget), spent: fromUnits(s.spent), remaining: fromUnits(s.budget - s.spent),
    expiresAtLedger: s.expires, currentLedger: s.ledger, expired: s.expired,
    payees: s.payees.map((p) => ({ to: p.to, cap: fromUnits(p.cap), spent: fromUnits(p.spent) })),
  };
}
