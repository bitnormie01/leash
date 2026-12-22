// A small x402 v2 shop for the demo: GET /report and GET /dataset on 127.0.0.1.
//   node src/merchant.js --pay-to G... [--port 4021] [--local-facilitator]
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { x402Facilitator } from '@x402/core/facilitator';
import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme as Facilitate } from '@x402/stellar/exact/facilitator';
import { ExactStellarScheme as Sell } from '@x402/stellar/exact/server';
import { friendbot, Keypair, preparePayee, toUnits, USDC } from './chain.js';

export const HOSTED = 'https://www.x402.org/facilitator';

/**
 * The released x402 facilitator run inside this process, with a throwaway fee
 * account. It takes no requests from outside, so there is nothing to protect.
 */
export async function localFacilitator() {
  const key = Keypair.random();
  await friendbot(key.publicKey());
  return new x402Facilitator().register('stellar:testnet', new Facilitate(
    [createEd25519Signer(key.secret(), 'stellar:testnet')], { areFeesSponsored: true }));
}

/** `goods` maps a path to { price, body }. */
export async function startShop({ payTo, goods, facilitator, port = 4021, log = () => {} }) {
  const resources = new x402ResourceServer(facilitator).register('stellar:testnet', new Sell());
  await resources.initialize();
  const offers = new Map();
  for (const [path, item] of Object.entries(goods)) {
    const [offer] = await resources.buildPaymentRequirements({
      scheme: 'exact', network: 'stellar:testnet', payTo,
      price: { asset: USDC, amount: String(toUnits(item.price)) }, maxTimeoutSeconds: 60,
    });
    offers.set(path, { offer, body: item.body });
  }
  const server = createServer(async (req, res) => {
    const found = offers.get(req.url);
    if (req.method !== 'GET' || !found) return res.writeHead(404).end();
    const url = `http://127.0.0.1:${server.address().port}${req.url}`;
    const challenge = () => res.writeHead(402, { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(
      { x402Version: 2, resource: { url }, accepts: [found.offer] }) }).end();
    const header = req.headers['payment-signature'];
    if (!header) return challenge();
    try {
      const payment = decodePaymentSignatureHeader(header);
      const verdict = await resources.verifyPayment(payment, found.offer);
      log({ step: 'verify', ...verdict });
      if (!verdict.isValid) return res.writeHead(402).end(verdict.invalidReason);
      const settled = await resources.settlePayment(payment, found.offer);
      log({ step: 'settle', ...settled });
      // Goods only after the ledger has the payment; a replayed signature fails here.
      if (!settled.success) return res.writeHead(402).end(settled.errorReason);
      res.writeHead(200, { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(settled) }).end(found.body);
    } catch (error) {
      log({ step: 'error', message: error.message });
      res.writeHead(502).end('the payment could not be processed');
    }
  });
  await new Promise((ready, fail) => server.once('error', fail).listen(port, '127.0.0.1', ready));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

export const GOODS = {
  '/report': { price: '1', body: 'Testnet market report: the goods are a placeholder string.\n' },
  '/dataset': { price: '3', body: 'Testnet dataset: the goods are a placeholder string.\n' },
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const flag = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const payTo = flag('--pay-to') ?? (await preparePayee()).publicKey();
  const local = process.argv.includes('--local-facilitator');
  const { base } = await startShop({
    payTo, goods: GOODS, port: Number(flag('--port') ?? 4021), log: (line) => console.log(JSON.stringify(line)),
    facilitator: local ? await localFacilitator() : new HTTPFacilitatorClient({ url: HOSTED }),
  });
  console.log(`shop paying ${payTo}\n${base}/report costs 1 USDC, ${base}/dataset costs 3 USDC`);
  console.log(`facilitator: ${local ? 'in this process' : HOSTED}`);
}
