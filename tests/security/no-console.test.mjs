// Test: No console.log/warn/error in client-side production code
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

const CLIENT_FILES = [
  'script.js',
  'push.js',
  'aparencia-admin.js',
  'aparencia-aplicar.js',
  'aparencia-cliente.js',
  'aparencia-service.js',
  'utils.js',
  'utils-cor.js',
  'utils-imagem.js',
  'printer.js'
];

function verificarConsoleLog(conteudo, arquivo) {
  const linhas = conteudo.split('\n');
  const problemas = [];
  
  linhas.forEach((linha, idx) => {
    // Ignorar comentários
    const linhaLimpa = linha.trim().replace(/^\/\/.*$/, '');
    
    // Verificar console.log, console.warn, console.error
    if (/console\.(log|warn|error)\s*\(/.test(linhaLimpa)) {
      problemas.push({ arquivo, linha: idx + 1, codigo: linha.trim() });
    }
  });
  
  return problemas;
}

test('No Console Log: client files should not have console.log/warn/error', () => {
  const todosProblemas = [];
  
  for (const arquivo of CLIENT_FILES) {
    try {
      const conteudo = lerArquivo(arquivo);
      const problemas = verificarConsoleLog(conteudo, arquivo);
      todosProblemas.push(...problemas);
    } catch (e) {
      // Arquivo pode não existir, ignorar
    }
  }
  
  if (todosProblemas.length > 0) {
    const detalhes = todosProblemas.map(p => `${p.arquivo}:${p.linha} - ${p.codigo}`).join('\n');
    throw new Error(`Encontrados ${todosProblemas.length} console.log/warn/error em código cliente:\n${detalhes}`);
  }
  
  assert.ok(true, 'Nenhum console.log/warn/error encontrado em arquivos cliente');
});

// API files CAN have console.error for serverless logging
test('API: api/notificar.js can have console.error for serverless logging', () => {
  const apiJs = lerArquivo('api/notificar.js');
  
  // Should have console.error for error logging (acceptable in serverless)
  const temConsoleError = /console\.error\s*\(/.test(apiJs);
  assert.ok(temConsoleError, 'api/notificar.js should have console.error for serverless error logging');
});