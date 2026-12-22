// Serve the built console on localhost (passkeys need a secure context).
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';

const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'] };
const port = Number(process.env.PORT ?? 4020);
createServer((req, res) => {
  const found = files[new URL(req.url, 'http://localhost').pathname];
  if (!found) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': `${found[1]}; charset=utf-8` });
  createReadStream(new URL(`../docs/${found[0]}`, import.meta.url)).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`console on http://localhost:${port}`));
