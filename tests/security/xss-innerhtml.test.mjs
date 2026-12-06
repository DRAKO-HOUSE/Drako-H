// Test: Detect XSS-vulnerable innerHTML patterns
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

const ALTO_RISCO_PADROES = [
  'produto.nome', 'produto.descricao', 'produto.foto', 'produto.categoria',
  'add.nome', 'add.descricao', 'add.preco',
  'batata.nome', 'batata.descricao',
  'pedido.cliente.nome', 'pedido.cliente.telefone', 'pedido.cliente.endereco', 'pedido.cliente.numero', 'pedido.cliente.bairro', 'pedido.cliente.referencia',
  'p.cliente.nome', 'p.cliente.telefone', 'p.codigo', 'p.tipo', 'p.status', 'p.total',
  'c.nome', 'c.icone', 'c.titulo', 'c.tipo', 'c.ordem',
  'b.nome', 'b.taxa',
  'a.nome', 'a.preco',
  'mensagem',
  'fotoUrl',
  'precoHtml', 'acaoHtml',
  'nomeCompleto',
  'sufixoBairro', 'detalhe',
  'htmlCartaoMeuPedido',
];

function encontrarInnerHTMLComDadosUsuario(conteudo) {
  const vulneraveis = [];
  
  // Regex para encontrar innerHTML assignments (inclui template literais multi-linha)
  const regexInnerHTML = /(\w+(?:\.\w+)*)\s*\.innerHTML\s*=\s*([\s\S]*?)(?=\n\s*(?:\w+\.|\w+\s*[=;{}]|function|const|let|var|if|for|while|return|})|\n\s*$)/g;
  
  let match;
  while ((match = regexInnerHTML.exec(conteudo)) !== null) {
    const [fullMatch, target, value] = match;
    const lineNumber = conteudo.substring(0, match.index).split('\n').length;
    
    // Verificar interpolações ${...} com dados sensíveis
    const interpolacoes = value.match(/\$\{([^}]+)\}/g) || [];
    const temDadosUsuarioInterpolado = interpolacoes.some(interp => {
      const expr = interp.slice(2, -1).trim();
      return ALTO_RISCO_PADROES.some(dado => expr.includes(dado));
    });
    
    // Verificar concatenação simples de strings com padrões de alto risco
    const temConcatUsuario = ALTO_RISCO_PADROES.some(padrao => value.includes(padrao));
    
    const isEmptyString = value.trim() === "''" || value.trim() === '""' || value.trim() === "''" || value.trim() === '""';
    
    if (temDadosUsuarioInterpolado || temConcatUsuario) {
      vulneraveis.push({
        linha: lineNumber,
        target,
        codigo: fullMatch.substring(0, 120) + (fullMatch.length > 120 ? '...' : ''),
        risco: 'ALTO'
      });
    } else if (!isEmptyString && !value.trim().startsWith("'") && !value.trim().startsWith('"')) {
      // Template literal não-vazio sem dados óbvios de usuário
      vulneraveis.push({
        linha: lineNumber,
        target,
        codigo: fullMatch.substring(0, 120) + (fullMatch.length > 120 ? '...' : ''),
        risco: 'MÉDIO'
      });
    }
  }
  
  return vulneraveis;
}

test('XSS innerHTML: script.js should not have innerHTML with user data (ALTO RISCO)', () => {
  const scriptJs = lerArquivo('script.js');
  const vulneraveis = encontrarInnerHTMLComDadosUsuario(scriptJs);
  
  const altoRisco = vulneraveis.filter(v => v.risco === 'ALTO');
  
  if (altoRisco.length > 0) {
    const detalhes = altoRisco.map(v => `  Linha ${v.linha} (${v.target}): ${v.codigo}`).join('\n');
    throw new Error(`Encontrados ${altoRisco.length} innerHTML de ALTO RISCO com dados de usuário:\n${detalhes}\n\nTotal analisados: ${vulneraveis.length}`);
  }
  
  assert.ok(true, 'Nenhum innerHTML de alto risco com dados de usuário encontrado');
});

test('XSS innerHTML: track medium risk innerHTML count', () => {
  const scriptJs = lerArquivo('script.js');
  const vulneraveis = encontrarInnerHTMLComDadosUsuario(scriptJs);
  
  const medioRisco = vulneraveis.filter(v => v.risco === 'MÉDIO');
  
  // Apenas registrar contagem (não falhar)
  console.log(`[INFO] innerHTML de risco médio: ${medioRisco.length}`);
  medioRisco.forEach(v => console.log(`  Linha ${v.linha} (${v.target}): ${v.codigo}`));
  
  assert.ok(true, 'Contagem de risco médio registrada');
});