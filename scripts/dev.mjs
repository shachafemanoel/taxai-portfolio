import { spawn } from 'node:child_process';
import { join } from 'node:path';

/**
 * Drop broken `--localstorage-file` (no path / next token is another flag).
 * Keeps valid `--localstorage-file <path>` or `--localstorage-file=path`.
 */
function cleanNodeOptions(raw) {
  if (!raw || !raw.trim()) return undefined;
  const tokens = [];
  const re = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|[^\s]+/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    const quoted = m[1] ?? m[2];
    tokens.push(
      quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : m[0],
    );
  }
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '--localstorage-file') {
      const next = tokens[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        out.push(t, next);
        i++;
      }
      continue;
    }
    if (t.startsWith('--localstorage-file=')) {
      const p = t.slice('--localstorage-file='.length);
      if (p) out.push(t);
      continue;
    }
    out.push(t);
  }
  const s = out.join(' ').trim();
  return s === '' ? undefined : s;
}

const env = { ...process.env };
const cleaned = cleanNodeOptions(env.NODE_OPTIONS);
if (cleaned === undefined) delete env.NODE_OPTIONS;
else env.NODE_OPTIONS = cleaned;

const win = process.platform === 'win32';
const nextBin = join(process.cwd(), 'node_modules', '.bin', win ? 'next.cmd' : 'next');
const child = spawn(nextBin, ['dev', '--port', '3001'], {
  env,
  stdio: 'inherit',
  shell: win,
});
child.on('exit', (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 0);
});
