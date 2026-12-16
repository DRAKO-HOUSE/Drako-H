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

test('Admin access requires both custom claim and UID in admins', () => {
  const rules = JSON.parse(lerArquivo('database.rules.json'));
  
  const rulesStr = JSON.stringify(rules);
  assert.ok(rulesStr.includes('auth.token.admin === true'),
    'Database rules should retain the admin custom claim check');
  assert.ok(rulesStr.includes("root.child('admins').child(auth.uid).val() === true"),
    'Database rules should require the authenticated UID in admins');
});

test('Admin UI confirms that the UID is present in admins', () => {
  const adminJs = lerArquivo('admin.js');
  assert.ok(adminJs.includes('admins/${usuario.uid}'));
  assert.ok(adminJs.includes('permissaoUid.val() !== true'));
});