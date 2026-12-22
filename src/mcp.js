#!/usr/bin/env node
// MCP server (stdio): the only way the agent spends. LEASH_CONFIG names the file
// the console or the demo wrote: { account, ruleId, agentSecret }.
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { buy, status } from './agent.js';

const leash = JSON.parse(readFileSync(process.env.LEASH_CONFIG ?? 'leash.json', 'utf8'));
const server = new McpServer({ name: 'leash', version: '0.2.0' });
const reply = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });

server.registerTool('leash_status', {
  description: 'Budget, spending, approved payees and expiry of your leash, read from Stellar Testnet.',
}, async () => reply(await status(leash)));

server.registerTool('buy', {
  description: 'Fetch a URL, paying in Testnet USDC with x402 if it asks. The smart account refuses payments outside the leash.',
  inputSchema: { url: z.string().url() },
}, async ({ url }) => reply(await buy(url, leash)));

await server.connect(new StdioServerTransport());
