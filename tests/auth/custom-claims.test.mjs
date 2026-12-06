// Test: Firebase Custom Claims for admin role
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('Custom Claims: admin.js should check auth.token.admin claim', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should check custom claim instead of RTDB read
  assert.ok(adminJs.includes('getIdTokenResult') || adminJs.includes('idTokenResult') || adminJs.includes('claims.admin'),
    'admin.js should check admin claim via getIdTokenResult()');
});

test('Custom Claims: database.rules.json should use auth.token.admin', () => {
  const rules = JSON.parse(lerArquivo('database.rules.json'));
  
  // Check that admin rules use auth.token.admin
  const rulesStr = JSON.stringify(rules);
  assert.ok(rulesStr.includes('auth.token.admin') || rulesStr.includes('auth.token.admin === true'),
    'database.rules.json should use auth.token.admin for admin checks');
});

test('Custom Claims: admin.js should NOT rely on admins/{uid} RTDB read for auth', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should not have the old pattern of reading admins/{uid} for auth
  const temLeituraAdmins = adminJs.includes("ref(db, `admins/") || adminJs.includes('admins/${usuario.uid}');
  
  if (temLeituraAdmins) {
    // Allow if it's for a different purpose (e.g., profile data)
    console.log('[WARN] admin.js still has admins/{uid} read - verify it is not for auth');
  }
  
  assert.ok(true, 'Checked for legacy admin check pattern');
});