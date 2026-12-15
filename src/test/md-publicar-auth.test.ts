import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { describe, expect, it } from 'vitest';

// Run the real entrypoint with isolated runtime adapters; no network or stored secrets.
function handler(saved: string | undefined) {
  let serve: ((req: Request) => Promise<Response>) | undefined;
  const source = readFileSync('supabase/functions/md-publicar/index.ts', 'utf8');
  const executable = ts.transpileModule(source.replace(/^import .*;\n/gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  runInNewContext(executable, {
    Buffer, timingSafeEqual, Response, console,
    createClient: () => ({}),
    Deno: {
      env: { get: (name: string) => name === 'MD_PUBLICAR_SEGREDO' ? saved : undefined },
      serve: (fn: (req: Request) => Promise<Response>) => { serve = fn; },
    },
  });
  if (!serve) throw new Error('Handler not registered');
  return serve;
}

const fixture = 'test-only-key-not-a-real-secret-12345';
const request = (key?: string) => new Request('https://example.test', {
  method: 'POST', headers: key ? { 'x-md-chave': key } : {}, body: '{',
});

describe('md-publicar authentication', () => {
  it('accepts the matching key with whitespace around the configured value', async () => {
    expect((await handler(` \n${fixture}\r\n `)(request(fixture))).status).toBe(400);
  });
  it('rejects a wrong key', async () => {
    expect((await handler(fixture)(request('wrong-key'))).status).toBe(401);
  });
  it('rejects a missing key', async () => {
    expect((await handler(fixture)(request())).status).toBe(401);
  });
  it('rejects an absent configured secret', async () => {
    expect((await handler(undefined)(request(fixture))).status).toBe(401);
  });
  it('preserves the minimum after trimming', async () => {
    expect((await handler(` ${'x'.repeat(31)} `)(request('x'.repeat(31)))).status).toBe(401);
  });
});
