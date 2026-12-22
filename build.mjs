// Bundle the console into docs/, which GitHub Pages can serve as it is.
import { copyFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

await build({
  entryPoints: ['web/app.js'], bundle: true, format: 'esm', minify: true, outfile: 'docs/app.js',
  legalComments: 'linked', define: { global: 'globalThis' },
});
copyFileSync('web/index.html', 'docs/index.html');
writeFileSync('docs/.nojekyll', '');
