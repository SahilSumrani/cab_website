import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const [action = 'dev', port = '3000'] = process.argv.slice(2);
const args = [
  require.resolve('next/dist/bin/next'),
  action,
  ...(action === 'build' ? [] : ['-p', port]),
];
const processChild = spawn(process.execPath, args, {
  stdio: 'inherit',
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
});
processChild.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => processChild.kill(signal));
