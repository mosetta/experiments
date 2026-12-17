import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyBuild } from './verifyBuild.mjs';

const out = mkdtempSync(join(tmpdir(), 'experiments-build-'));
try {
  execFileSync('mosetta', ['build', '--root', '.', '--standalone', '--out', out], { stdio: 'inherit' });
  await verifyBuild(out);
} finally {
  rmSync(out, { recursive: true, force: true });
}
