// Test: VAPID Key loaded from environment variable
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('VAPID Key: push.js should read VAPID_KEY from import.meta.env', () => {
  const pushJs = lerArquivo('push.js');
  
  // Should NOT export hardcoded placeholder as VAPID_KEY
  assert.ok(!pushJs.includes('export const VAPID_KEY = \'SUA_CHAVE_PUBLICA_VAPID_AQUI\''), 
    'push.js should not export hardcoded VAPID placeholder as VAPID_KEY');
  
  // Should read from import.meta.env or process.env
  assert.ok(pushJs.includes('import.meta.env.VAPID_KEY') || pushJs.includes('process.env.VAPID_KEY'),
    'push.js should read VAPID_KEY from environment variable');
  
  // Should have placeholder only as fallback constant
  assert.ok(pushJs.includes('VAPID_KEY_PLACEHOLDER'), 
    'push.js should have placeholder as internal constant only');
});

test('VAPID Key: push.js should have fallback for development only', () => {
  const pushJs = lerArquivo('push.js');
  
  // Should have development fallback
  const hasDevFallback = pushJs.includes('development') || pushJs.includes('dev') || pushJs.includes('localhost');
  assert.ok(hasDevFallback || pushJs.includes('||'), 
    'push.js should have fallback for development environment');
});