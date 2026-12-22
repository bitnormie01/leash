// Facts read back from the ledger, used to write and to check the evidence file.
import { Address, scValToNative, TransactionBuilder } from '@stellar/stellar-sdk';
import { PASSPHRASE } from './chain.js';

export async function horizon(hash) {
  const res = await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`);
  if (!res.ok) throw Error(`Horizon has no ${hash} (${res.status})`);
  return res.json();
}

/** The SEP-41 transfer a transaction asked for, also inside a fee bump. */
export function transferOf(envelopeXdr) {
  let tx = TransactionBuilder.fromXDR(envelopeXdr, PASSPHRASE);
  tx = tx.innerTransaction ?? tx;
  const call = tx.operations[0].func.value;
  const [from, to, amount] = call.args.map(scValToNative);
  if (call.functionName.toString() !== 'transfer') throw Error('not a transfer');
  return { token: Address.fromScAddress(call.contractAddress).toString(), from, to, amount: String(amount) };
}

export { contractErrors } from './chain.js';
