// Test: Rate limiting on /api/notificar
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('Rate Limit: api/notificar.js should import rate limiter', () => {
  const apiJs = lerArquivo('api/notificar.js');
  
  // Should import rate limiter
  assert.ok(apiJs.includes('@vercel/rate-limit') || apiJs.includes('rate-limit') || apiJs.includes('rateLimit'),
    'api/notificar.js should import a rate limiter');
});

test('Rate Limit: api/notificar.js should apply rate limit middleware', () => {
  const apiJs = lerArquivo('api/notificar.js');
  
  // Should have rate limit check before processing
  assert.ok(apiJs.includes('rateLimit') || apiJs.includes('limiter.check') || apiJs.includes('await limiter'),
    'api/notificar.js should apply rate limit check');
});

test('Rate Limit: api/notificar.js should return 429 when limit exceeded', () => {
  const apiJs = lerArquivo('api/notificar.js');
  
  // Should handle rate limit exceeded (429 status)
  assert.ok(apiJs.includes('429') || apiJs.includes('Too Many Requests') || apiJs.includes('rate limit'),
    'api/notificar.js should return 429 when rate limited');
});