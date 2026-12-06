// Test: Pagination for clientes listener
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('Pagination: admin.js should use limitToLast for clientes', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should use limitToLast or limitToFirst for clientes
  assert.ok(adminJs.includes('limitToLast') || adminJs.includes('limitToFirst'),
    'admin.js should use pagination (limitToLast/limitToFirst) for clientes');
  
  // Should have pagination UI (next/prev buttons or infinite scroll)
  assert.ok(adminJs.includes('pagina') || adminJs.includes('paginação') || adminJs.includes('carregarMais') || adminJs.includes('loadMore'),
    'admin.js should have pagination UI controls');
});

test('Pagination: clientes listener should not load all at once', () => {
  const adminJs = lerArquivo('admin.js');
  
  // Should use limitToLast for clientes pagination
  assert.ok(adminJs.includes('limitToLast(50)'), 'clientes listener should use limitToLast(50)');
  
  // Should have pagination query with orderByChild
  assert.ok(adminJs.includes('orderByChild') && adminJs.includes('atualizadoEm'), 
    'clientes listener should order by atualizadoEm');
});