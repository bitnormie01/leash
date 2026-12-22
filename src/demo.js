// The whole story on Testnet with throwaway keys and no setup: create a leash,
// let an agent buy through the MCP server, watch the chain refuse it, revoke.
//   node src/demo.js [--local-facilitator] [--record]
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { HTTPFacilitatorClient } from '@x402/core/server';
import {
  createAccount, createLeash, ed25519Signer, friendbot, fromUnits, fund, Keypair, revokeLeash,
  preparePayee, FAULTS,
} from './chain.js';
import { DEPLOYED } from './deployed.js';
import { softwarePasskey } from './passkey.js';
import { GOODS, HOSTED, localFacilitator, startShop } from './merchant.js';
import { contractErrors, horizon } from './record.js';
import { refusedTransaction } from './hostile.js';

const record = { network: 'stellar:testnet', recordedAt: new Date().toISOString(), policy: DEPLOYED.policy };
const step = (title) => console.log(`\n== ${title}`);
const xlm = async (hash) => (Number((await horizon(hash)).fee_charged) / 1e7).toFixed(4);
const workdir = new URL('../artifacts/private/', import.meta.url);
mkdirSync(workdir, { recursive: true });

step('Owner: a passkey (software stand-in here) and a smart account holding 10 test USDC');
const payer = Keypair.random();
await friendbot(payer.publicKey());
const [shopA, shopB, shopC] = await Promise.all([preparePayee(), preparePayee(), preparePayee()]);
const owner = await softwarePasskey();
const agent = Keypair.random();
const { account, hash: createTx } = await createAccount(payer, owner);
const fundTx = (await fund(payer, account, '10')).hash;
console.log(`account ${account}`);

step('Owner: leash of 5 USDC for 7 days; shop A up to 4, shop B up to 5; shop C not listed');
const leash = await createLeash(payer, account, owner, ed25519Signer(agent), {
  budget: '5', lifetime: 7 * 17_280,
  payees: [{ to: shopA.publicKey(), cap: '4' }, { to: shopB.publicKey(), cap: '5' }],
});
console.log(`rule ${leash.ruleId}; fees paid by the owner: ${await xlm(leash.hash)} XLM, storage ${await xlm(leash.rentHash)} XLM`);
Object.assign(record, {
  account, ruleId: leash.ruleId, budget: '5', expiresAtLedger: leash.expires,
  payees: { shopA: shopA.publicKey(), shopB: shopB.publicKey(), unlisted: shopC.publicKey() },
  setup: { createTx, fundTx, leashTx: leash.hash, rentTx: leash.rentHash },
});

let local = process.argv.includes('--local-facilitator');
const hosted = new HTTPFacilitatorClient({ url: HOSTED });
const facilitator = local ? await localFacilitator() : hosted;
record.facilitator = local ? 'released @x402/stellar, run locally' : HOSTED;
const shops = {};
const settlements = [];
for (const [name, key] of Object.entries({ A: shopA, B: shopB, C: shopC })) {
  shops[name] = await startShop({
    payTo: key.publicKey(), goods: GOODS, facilitator, port: 0,
    log: (line) => { if (line.step !== 'verify' || !line.isValid) console.log('  shop:', JSON.stringify(line)); },
  });
}

const config = new URL('leash.json', workdir);
writeFileSync(config, JSON.stringify({ account, ruleId: leash.ruleId, agentSecret: agent.secret() }), { mode: 0o600 });
const mcp = new Client({ name: 'leash-demo', version: '0.2.0' });
await mcp.connect(new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('mcp.js', import.meta.url))],
  env: { ...process.env, LEASH_CONFIG: fileURLToPath(config) }, stderr: 'inherit',
}));
const call = async (name, args = {}) => JSON.parse((await mcp.callTool({ name, arguments: args })).content[0].text);

record.purchases = [];
record.refusals = [];
async function agentBuys(shop, path, expect) {
  const got = await call('buy', { url: shops[shop].base + path });
  const line = `shop ${shop} ${path} (${got.amount} USDC)`;
  if (expect === 'paid') {
    if (!got.paid) throw Error(`${line} was not paid: ${JSON.stringify(got)}`);
    const fee = await xlm(got.transaction);
    console.log(`  agent: ${line} -> paid, fee ${fee} XLM, tx ${got.transaction}`);
    record.purchases.push({ tx: got.transaction, to: got.payTo, amount: got.amount, feeXlm: fee });
  } else {
    if (got.paid || got.refused !== expect) throw Error(`${line}: expected ${expect}, got ${JSON.stringify(got)}`);
    console.log(`  agent: ${line} -> refused in simulation: ${got.refused}`);
  }
}

step('Agent (MCP tool "buy"): two purchases inside the leash');
await agentBuys('A', '/report', 'paid');
await agentBuys('A', '/dataset', 'paid');
console.log('  agent status:', JSON.stringify(await call('leash_status'), (k, v) => (k === 'to' ? undefined : v)));

step('Agent: three purchases outside it');
await agentBuys('C', '/report', 'PayeeNotAllowed');
await agentBuys('A', '/report', 'PayeeCapExceeded');
await agentBuys('B', '/dataset', 'BudgetExceeded');

step('A hijacked agent skips every client check and submits anyway');
for (const [to, amount, code] of [[shopC, '1', 5], [shopA, '1', 6], [shopB, '3', 7]]) {
  const failed = await refusedTransaction({ payer, account, agent, ruleId: leash.ruleId,
    to: to.publicKey(), amount, template: shopB.publicKey() });
  if (!contractErrors(failed.result.diagnosticEventsXdr, DEPLOYED.policy).includes(code)) {
    throw Error(`${failed.hash} failed without the policy error ${code}`);
  }
  console.log(`  ledger: FAILED with ${FAULTS[code]}, tx ${failed.hash}`);
  record.refusals.push({ tx: failed.hash, to: to.publicKey(), amount, code, error: FAULTS[code] });
}

step('Agent: the last USDC of budget still works');
await agentBuys('B', '/report', 'paid');

step('Owner: revoke');
record.revokeTx = (await revokeLeash(payer, account, owner, leash.ruleId)).hash;
await agentBuys('B', '/report', 'ContextRuleNotFound (leash revoked)');
console.log('  agent status:', JSON.stringify(await call('leash_status')));

await mcp.close();
for (const shop of Object.values(shops)) shop.server.close();
if (process.argv.includes('--record')) {
  writeFileSync(new URL('../evidence/testnet.json', import.meta.url), `${JSON.stringify(record, null, 2)}\n`);
  console.log('\nwrote evidence/testnet.json');
}
console.log(`\ndone: facilitator ${record.facilitator}`);
