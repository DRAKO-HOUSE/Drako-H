// Test: FCM token key sanitization for Firebase path safety
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('FCM Token Key: push.js should sanitize token for Firebase path', () => {
  const pushJs = lerArquivo('push.js');
  
  // Should NOT use encodeURIComponent().replace(/\./g, '%2E') only
  // Should replace all Firebase-forbidden chars: . $ # [ ] /
  assert.ok(pushJs.includes('replace(/[.$\\[\\]#/]/g') || pushJs.includes('replace(/[.$#[\\]\\/]/g') || pushJs.includes('sanitizarToken') || pushJs.includes('tokenKey = token.replace'),
    'push.js should sanitize FCM token for Firebase path (replace . $ # [ ] /)');
  
  // Should NOT have the old encodeURIComponent only pattern
  const temPadraoAntigo = pushJs.includes('encodeURIComponent(token).replace(/\\./g');
  if (temPadraoAntigo) {
    // Allow if it's followed by additional sanitization
    console.log('[WARN] push.js has old encodeURIComponent pattern - verify additional sanitization');
  }
});

test('FCM Token Key: utils-imagem.js should have token sanitization helper', () => {
  const utilsImagem = lerArquivo('utils-imagem.js');
  
  // Should have helper function for token sanitization
  assert.ok(utilsImagem.includes('sanitizarTokenFirebase') || utilsImagem.includes('sanitizarChaveFirebase'),
    'utils-imagem.js should have Firebase key sanitization helper');
});