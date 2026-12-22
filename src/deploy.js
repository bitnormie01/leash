// Upload and deploy the policy, then print the id to put in src/deployed.js.
//   stellar contract build --package leash-policy --profile release && node src/deploy.js
import { readFileSync } from 'node:fs';
import { Address, Operation, scValToNative } from '@stellar/stellar-sdk';
import { friendbot, Keypair, send } from './chain.js';

const wasm = readFileSync(new URL('../target/wasm32v1-none/release/leash_policy.wasm', import.meta.url));
const deployer = Keypair.random();
await friendbot(deployer.publicKey());
const upload = await send(deployer, Operation.uploadContractWasm({ wasm }), 'upload');
const wasmHash = scValToNative(upload.result.returnValue);
const created = await send(deployer, Operation.createCustomContract({
  address: new Address(deployer.publicKey()), wasmHash,
  salt: crypto.getRandomValues(new Uint8Array(32)), constructorArgs: [],
}), 'deploy');
console.log(JSON.stringify({
  policy: scValToNative(created.result.returnValue), policyWasmHash: Buffer.from(wasmHash).toString('hex'),
  uploadTx: upload.hash, deployTx: created.hash,
}, null, 2));
