// Check evidence/testnet.json against the public network. No key, no account.
import { readFileSync } from 'node:fs';
import { server, toUnits, USDC, view, address, leashStatus } from './chain.js';
import { DEPLOYED } from './deployed.js';
import { contractErrors, horizon, transferOf } from './record.js';

const record = JSON.parse(readFileSync(new URL('../evidence/testnet.json', import.meta.url), 'utf8'));
const check = (ok, what) => {
  if (!ok) throw Error(`FAILED: ${what}`);
  console.log(`ok  ${what}`);
};

async function transaction(tx, successful, what) {
  const found = await horizon(tx.tx ?? tx);
  check(found.successful === successful, `${what}: ${successful ? 'succeeded' : 'failed'} on ledger ${found.ledger}`);
  return found;
}

const instance = await server.getContractInstance(DEPLOYED.policy);
const hash = Buffer.from(instance.executable.wasmHash.toBytes()).toString('hex');
check(hash === DEPLOYED.policyWasmHash && record.policy === DEPLOYED.policy, `policy ${DEPLOYED.policy} runs ${hash.slice(0, 12)}...`);

await transaction(record.setup.leashTx, true, 'leash created');
for (const [list, successful] of [[record.purchases, true], [record.refusals, false]]) {
  for (const item of list) {
    const found = await transaction(item, successful, successful ? `purchase of ${item.amount} USDC` : `refusal ${item.error}`);
    const t = transferOf(found.envelope_xdr);
    check(t.token === USDC && t.from === record.account && t.to === item.to && t.amount === String(toUnits(item.amount)),
      '    transfer matches: account, payee, amount');
    if (successful) continue;
    const got = await server.getTransaction(item.tx);
    if (got.status === 'NOT_FOUND') console.log('--  policy diagnostic no longer kept by the public RPC (about a week)');
    else check(contractErrors(got.diagnosticEventsXdr, DEPLOYED.policy).includes(item.code), `    raised by the policy: ${item.error}`);
  }
}
await transaction(record.revokeTx, true, 'leash revoked');
check(await leashStatus(record.account, record.ruleId) === null, 'the policy no longer holds the revoked leash');
const balance = await view(USDC, 'balance', [address(record.account)]);
console.log(`\nverified. ${record.purchases.length} purchases, ${record.refusals.length} refusals; account balance ${Number(balance) / 1e7} USDC`);
