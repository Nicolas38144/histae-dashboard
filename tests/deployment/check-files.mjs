import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
const paths = directory
  ? readdirSync(directory, { recursive: true })
  : execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);

const secrets = [
  /^\s*(?:export\s+)?(?:[A-Z0-9]+_)*(?:PASSWORD|SECRET|API_KEY|PRIVATE_KEY|TOKEN)\s*=\s*["']?[A-Za-z0-9_+./=-]{12,}/im,
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /\b(?:github_pat_[\w]{60,}|gh[pousr]_[\w]{35,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk_live_[a-zA-Z0-9]{16,})\b/,
  /\beyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{16,}\b/,
  /\b(?:password|client_secret|api_key|access_token|refresh_token|bootstrap_token|_authToken)\s*["']?\s*[:=]\s*["'][^"'\s]{20,}["']/i,
  /\b(?:postgres(?:ql)?|mysql|redis|https?):\/\/[^\s/:]+:[^\s/@]+@/i,
];
let failures = 0;
for (const name of paths) {
  const file = directory ? join(directory, name) : name;
  const stat = lstatSync(file);
  const path = name.replaceAll('\\', '/');
  const privatePath = /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.netrc|id_rsa|id_ed25519|\.aws|\.git)(?:\/|$)|\.(?:p12|pfx|pem|key)$/i.test(path);
  const forbidden = (privatePath && (directory || path !== '.env.example'))
    || (directory && /\.(?:map|ts|tsx|log)$/i.test(path));
  const contents = stat.isFile() ? readFileSync(file, 'utf8') : '';
  if (forbidden || stat.isSymbolicLink() || (stat.isFile() && secrets.some(pattern => pattern.test(contents)))) {
    // No contents, matched values or user-controlled file names in CI logs.
    failures++;
  }
}
if (failures) throw new Error(`Rejected ${failures} potentially sensitive files. Inspect locally.`);
console.log(`Checked ${paths.length} entries.`);
