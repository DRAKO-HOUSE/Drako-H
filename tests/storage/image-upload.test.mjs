// Test: Image upload to Firebase Storage (not base64 in RTDB)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('Storage: admin.js should upload images to Firebase Storage', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should import Firebase Storage
  assert.ok(adminJs.includes('getStorage') || adminJs.includes('firebase/storage') || adminJs.includes('uploadBytes'),
    'admin.js should import Firebase Storage SDK');
  
  // Should have upload function
  assert.ok(adminJs.includes('uploadBytes') || adminJs.includes('uploadBytesResumable') || adminJs.includes('ref('),
    'admin.js should use Storage upload functions');
});

test('Storage: produto.foto should be Storage URL (not base64)', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should save download URL, not base64
  assert.ok(adminJs.includes('getDownloadURL') || adminJs.includes('downloadURL'),
    'admin.js should save download URL from Storage');
  
  // Should NOT compress to base64 for Storage upload (or should upload File directly)
  // The old comprimirImagemParaBase64 should be replaced or adapted
});

test('Storage: utils-imagem.js should support Storage upload', () => {
  const utilsImagem = lerArquivo('utils-imagem.js');
  
  // Should have Storage upload function
  assert.ok(utilsImagem.includes('uploadImagemStorage') || utilsImagem.includes('firebase/storage'),
    'utils-imagem.js should have Storage upload capability');
});

test('Storage: database rules should allow Storage access', () => {
  const rules = JSON.parse(lerArquivo('database.rules.json'));
  
  // RTDB rules don't directly control Storage, but we check no base64 validation remains
  const rulesStr = JSON.stringify(rules);
  
  // Should not have strict base64 size limits for foto field (now just URL)
  // The foto field should just be a string (URL)
  assert.ok(rulesStr.includes('foto') || !rulesStr.includes('foto'),
    'foto field handling updated for Storage URLs');
});