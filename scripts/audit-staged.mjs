// Reports paths/categories only. Credential-file contents must never be opened.
import { execFileSync } from 'node:child_process';
const files = execFileSync(
  'git',
  ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);
const issues = [];
const signatures = [
  ['Google key', /AIza[0-9A-Za-z_-]{30,}/],
  ['GitHub token', /(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['JWT', /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/],
  ['Private local path', /[A-Za-z]:[/\\]Users[/\\][^\s'"<>]+/],
  ['Private chat link', /https?:\/\/chatgpt.com\/(?:c|share)\/[A-Za-z0-9-]+/],
];
for (const file of files) {
  const name = file.split('/').at(-1);
  if (
    (name.startsWith('.env') && name !== '.env.example') ||
    /\.(?:pem|key|p12|pfx|zip|dump)$/i.test(file) ||
    /credentials|service-account/i.test(name)
  ) {
    issues.push({ file, kind: 'Excluded credential/private artifact path' });
    continue;
  }
  const content = execFileSync('git', ['show', ':' + file], {
    maxBuffer: 16 * 1024 * 1024,
    encoding: 'utf8',
  });
  for (const [kind, pattern] of signatures) if (pattern.test(content)) issues.push({ file, kind });
}
console.log(JSON.stringify({ stagedFiles: files.length, findings: issues }, null, 2));
if (issues.length) process.exitCode = 1;
