// The owner's console. Everything runs in the browser against Testnet.
import {
  createAccount, createLeash, ed25519Signer, friendbot, fromUnits, fund, Keypair, leashStatus, payments,
  preparePayee, revokeLeash, usdcBalance,
} from '../src/chain.js';
import { passkeyFrom, registerPasskey } from '../src/passkey.js';

const $ = (id) => document.getElementById(id);
const STORE = 'leash-testnet';
const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
const save = (more) => localStorage.setItem(STORE, JSON.stringify(Object.assign(saved, more)));
const payer = () => Keypair.fromSecret(saved.payer);
let watching = null;

const say = (text) => { $('note').textContent = text; };
const short = (a) => `${a.slice(0, 6)}...${a.slice(-6)}`;
const explorer = (kind, id, label = short(id)) => {
  const a = document.createElement('a');
  a.href = `https://stellar.expert/explorer/testnet/${kind}/${id}`;
  a.target = '_blank';
  a.rel = 'noreferrer';
  a.textContent = label;
  return a;
};
const row = (...cells) => {
  const tr = document.createElement('tr');
  for (const c of cells) tr.insertCell().append(c);
  return tr;
};

/** Run one action with the buttons locked and its error shown. */
async function busy(work) {
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach((b) => { b.disabled = true; });
  try { await work(); } catch (error) { say(`Failed: ${error.message}`); } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

function showOwner() {
  $('forget').hidden = !saved.account;
  $('create').hidden = Boolean(saved.account);
  $('s-leash').hidden = !saved.account;
  $('account').replaceChildren();
  if (saved.account) $('account').append('Account ', explorer('contract', saved.account, saved.account));
}

async function refresh() {
  if (!watching) return;
  const { account, ruleId } = watching;
  const [s, balance] = await Promise.all([leashStatus(account, ruleId), usdcBalance(account)]);
  if (watching.account !== account || watching.ruleId !== ruleId) return;
  const mine = account === saved.account && ruleId === saved.ruleId;
  $('meters').hidden = false;
  $('owner-actions').hidden = !mine || !s;
  $('agent-help').hidden = !mine || !s;
  $('payees').replaceChildren();
  if (s) {
    $('headline').textContent = `${fromUnits(s.budget - s.spent)} of ${fromUnits(s.budget)} USDC left to the agent `
      + `(account holds ${fromUnits(balance)})`;
    $('bar').value = Number(s.spent) / Number(s.budget);
    const days = ((s.expires - s.ledger) * 5) / 86400;
    $('expiry').textContent = s.expired ? 'Expired: the agent can no longer sign.'
      : `Expires at ledger ${s.expires}, in about ${days.toFixed(1)} days.`;
    for (const p of s.payees) $('payees').append(row(explorer('account', p.to), fromUnits(p.spent), fromUnits(p.cap)));
  } else {
    $('headline').textContent = `No active leash under rule ${ruleId}: revoked, or never created.`;
    $('bar').value = 0;
    $('expiry').textContent = `Account holds ${fromUnits(balance)} USDC.`;
  }
  // The limits above come from contract state; a failed event scan must not hide them.
  const sent = await payments(account).catch(() => null);
  if (!sent) return;
  $('history').replaceChildren(...sent.reverse().map((p) => row(
    new Date(p.at).toLocaleString(), `${fromUnits(p.amount)} USDC to ${short(p.to)}`, explorer('tx', p.hash))));
}

function watch(account, ruleId) {
  watching = { account, ruleId };
  Object.assign($('watch').elements.account, { value: account });
  $('watch').elements.rule.value = ruleId;
  return refresh();
}

$('create').onclick = () => busy(async () => {
  say('Waiting for your passkey...');
  const passkey = saved.passkey ?? await registerPasskey();
  save({ passkey, payer: saved.payer ?? Keypair.random().secret() });
  say('Funding the fee key from Friendbot...');
  await friendbot(payer().publicKey());
  say('Creating the smart account...');
  const { account } = await createAccount(payer(), passkeyFrom(passkey));
  say('Buying 10 test USDC for the account...');
  await fund(payer(), account, '10');
  save({ account });
  showOwner();
  say('Account ready. Now set the leash.');
});

$('shops').onclick = () => busy(async () => {
  say('Creating two test shops on Testnet...');
  const [a, b] = await Promise.all([preparePayee(), preparePayee()]);
  const form = $('leash').elements;
  form.to0.value = a.publicKey();
  form.to1.value = b.publicKey();
  say(`Shops ready. To sell from the first: npm run shop -- --pay-to ${a.publicKey()}`);
});

$('leash').onsubmit = (event) => {
  event.preventDefault();
  busy(async () => {
    const f = event.target.elements;
    const payees = [0, 1, 2].map((i) => ({ to: f[`to${i}`].value.trim(), cap: f[`cap${i}`].value }))
      .filter((p) => p.to);
    const agent = Keypair.random();
    say('Approve with your passkey. Then the leash is written and its storage paid for...');
    const leash = await createLeash(payer(), saved.account, passkeyFrom(saved.passkey), ed25519Signer(agent), {
      budget: f.budget.value, payees, lifetime: Number(f.days.value) * 17_280,
    });
    save({ ruleId: leash.ruleId, agentSecret: agent.secret() });
    await watch(saved.account, leash.ruleId);
    say(`Leash active as rule ${leash.ruleId}.`);
  });
};

$('watch').onsubmit = (event) => {
  event.preventDefault();
  const f = event.target.elements;
  busy(async () => {
    say('Reading from Testnet...');
    await watch(f.account.value.trim(), Number(f.rule.value));
    say('');
  });
};

$('revoke').onclick = () => busy(async () => {
  say('Approve the revocation with your passkey...');
  await revokeLeash(payer(), saved.account, passkeyFrom(saved.passkey), saved.ruleId);
  await refresh();
  say('Revoked. The agent key can no longer spend from this account.');
});

$('download').onclick = () => {
  const config = { account: saved.account, ruleId: saved.ruleId, agentSecret: saved.agentSecret };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(config)], { type: 'application/json' }));
  a.download = 'leash.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

$('forget').onclick = () => { localStorage.removeItem(STORE); location.reload(); };

showOwner();
const query = new URLSearchParams(location.search);
const initial = query.get('account') ? [query.get('account'), Number(query.get('rule') ?? 1)]
  : saved.ruleId ? [saved.account, saved.ruleId] : null;
if (initial) watch(...initial).catch((e) => say(`Failed: ${e.message}`));
setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, 8000);
