import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { Buffer } from 'node:buffer';
import { createHash, timingSafeEqual } from 'node:crypto';
import { describe, expect, it } from 'vitest';

// Run the real entrypoint with isolated runtime adapters; no network or stored secrets.
function handler(expectedDigest: string) {
  let serve: ((req: Request) => Promise<Response>) | undefined;
  const source = readFileSync('supabase/functions/md-publicar/index.ts', 'utf8')
    .replace(/const CHAVE_SCRIPT_SHA256 = "[0-9a-f]{64}";/, `const CHAVE_SCRIPT_SHA256 = "${expectedDigest}";`);
  const executable = ts.transpileModule(source.replace(/^import .*;\n/gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  runInNewContext(executable, {
    Buffer, createHash, timingSafeEqual, Response, console,
    createClient: () => ({}),
    Deno: {
      env: { get: () => undefined },
      serve: (fn: (req: Request) => Promise<Response>) => { serve = fn; },
    },
  });
  if (!serve) throw new Error('Handler not registered');
  return serve;
}

const fixture = 'test-only-key-not-a-real-secret-12345';
const fixtureDigest = createHash('sha256').update(fixture, 'utf8').digest('hex');
const request = (key?: string) => new Request('https://example.test', {
  method: 'POST', headers: key === undefined ? {} : { 'x-md-chave': key }, body: '{',
});

describe('md-publicar authentication', () => {
  it('accepts a key whose lowercase SHA-256 matches', async () => {
    expect((await handler(fixtureDigest)(request(fixture))).status).toBe(400);
  });
  it('rejects a wrong key', async () => {
    expect((await handler(fixtureDigest)(request('wrong-key'))).status).toBe(401);
  });
  it('rejects a missing key', async () => {
    expect((await handler(fixtureDigest)(request())).status).toBe(401);
  });
  it('rejects an empty key', async () => {
    expect((await handler(fixtureDigest)(request(''))).status).toBe(401);
  });
});
