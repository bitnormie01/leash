// What a compromised agent can do with its key: sign an over-limit transfer and
// submit it without simulating. The ledger records the failure.
import { SorobanDataBuilder, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  address, ed25519Signer, i128, invoke, PASSPHRASE, sendSigned, server, signEntry, simulate, toUnits, USDC,
} from './chain.js';


export async function refusedTransaction({ payer, account, agent, ruleId, to, amount, template }) {
  const transfer = (dest, value, auth) => invoke(USDC, 'transfer',
    [address(account), address(dest), i128(toUnits(value))], auth);
  const until = (await server.getLatestLedger()).sequence + 100;
  const signed = async (dest, value) => {
    const recorded = await simulate(payer.publicKey(), transfer(dest, value));
    if (!recorded.result) throw Error(recorded.error);
    const auth = [await signEntry(recorded.result.auth[0], ed25519Signer(agent), ruleId, until)];
    return { recorded, auth };
  };
  // A refused payment has no successful simulation, so it borrows the footprint
  // and resources of an allowed one and adds its own recipient's entries.
  const good = await signed(template, '0.1');
  const enforced = await simulate(payer.publicKey(), transfer(template, '0.1', good.auth));
  if (!enforced.transactionData) throw Error(enforced.error);
  const bad = await signed(to, amount);
  const a = enforced.transactionData.build();
  const b = bad.recorded.transactionData.build();
  const unique = (keys) => [...new Map(keys.map((k) => [k.toXdr('base64'), k])).values()];
  const readWrite = unique([...a.resources.footprint.readWrite, ...b.resources.footprint.readWrite]);
  const written = new Set(readWrite.map((k) => k.toXdr('base64')));
  const readOnly = unique([...a.resources.footprint.readOnly, ...b.resources.footprint.readOnly])
    .filter((k) => !written.has(k.toXdr('base64')));
  const resourceFee = BigInt(enforced.minResourceFee) * 3n + 1_000_000n;
  const data = new SorobanDataBuilder().setReadOnly(readOnly).setReadWrite(readWrite)
    .setResources(Math.ceil(a.resources.instructions * 1.3), a.resources.diskReadBytes + 2000,
      a.resources.writeBytes + 2000)
    .setResourceFee(resourceFee).build();
  const source = await server.getAccount(payer.publicKey());
  const tx = new TransactionBuilder(source, { fee: '100000', networkPassphrase: PASSPHRASE })
    .setSorobanData(data).addOperation(transfer(to, amount, bad.auth)).setTimeout(120).build();
  tx.sign(payer);
  return sendSigned(tx, 'FAILED');
}
