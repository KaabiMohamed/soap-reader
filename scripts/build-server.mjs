/**
 * Bundle the portable CLI + server + src/core into a single ESM file
 * (dist-web/soap-viewer.mjs). Node built-ins stay external; everything else is
 * inlined so the dist-web/ folder runs with no node_modules.
 */
import { build } from 'esbuild'
import { chmodSync } from 'node:fs'

const outfile = 'dist-web/soap-viewer.mjs'

await build({
  entryPoints: ['src/server/cli.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile,
  banner: {
    js: [
      '#!/usr/bin/env node',
      // Shims so bundled CJS deps can use require/__dirname under ESM.
      "import { createRequire as __cr } from 'node:module';",
      'const require = __cr(import.meta.url);'
    ].join('\n')
  },
  logLevel: 'info'
})

chmodSync(outfile, 0o755)
console.log(`\n  built ${outfile}`)
