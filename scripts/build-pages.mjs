import { spawnSync } from 'node:child_process';
for (const args of [['scripts/copy-ocr-assets.mjs'], ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.pages.config.ts']]) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
// The office connector, one file with the app's own order rules, beside the files program (scripts/connector).
const connector = spawnSync('node_modules/.bin/esbuild', ['scripts/connector/mawatheeq-connector.ts', '--bundle', '--platform=node', '--format=esm', '--target=node18', '--define:process.env.NEXT_PUBLIC_DATA_BACKEND="supabase"',
  '--outfile=dist-pages/helper/mawatheeq-connector.mjs', '--banner:js=#!/usr/bin/env node', '--log-level=warning'], { stdio: 'inherit' });
if (connector.error) throw connector.error;
if (connector.status !== 0) process.exit(connector.status || 1);
