/**
 * Script de Migração - Múltiplos Sabores por Produto
 * 
 * Este script é IDEMPOTENTE - pode ser executado múltiplas vezes sem duplicar dados.
 * 
 * O que faz:
 * 1. Adiciona configSabores padrão (obrigatorio: false, maxEscolhas: 1) para produtos que não têm
 * 2. NÃO apaga dados existentes
 * 3. NÃO modifica sabores existentes de combos (saboresPermitidos)
 * 
 * Como executar:
 * 1. Faça backup do banco: console.firebase.google.com > Realtime Database > Exportar JSON
 * 2. No console do navegador (F12) na página admin.html logado como admin:
 *    - Cole este script e execute
 *    - Ou salve como arquivo e execute via Node.js com firebase-admin
 * 
 * IMPORTANTE: Execute APÓS publicar as novas rules no Firebase Console.
 */

// Configuração para execução no console do navegador (admin.html)
// O script usa o Firebase já inicializado na página

async function migrarProdutosParaSabores() {
  if (typeof firebase === 'undefined' || !firebase.apps?.length) {
    console.error('Firebase não inicializado. Execute na página admin.html logado como admin.');
    return;
  }

  const db = firebase.database();
  const produtosRef = db.ref('produtos');
  
  console.log('🔄 Iniciando migração de produtos para suporte a sabores...');
  
  try {
    const snapshot = await produtosRef.once('value');
    const produtos = snapshot.val() || {};
    
    let atualizados = 0;
    let jaTinhamConfig = 0;
    let total = Object.keys(produtos).length;
    
    console.log(`📦 Encontrados ${total} produtos`);
    
    const updates = {};
    
    for (const [id, produto] of Object.entries(produtos)) {
      if (!produto) {continue;}
      
      // Verifica se já tem configSabores
      if (produto.configSabores && typeof produto.configSabores === 'object') {
        jaTinhamConfig++;
        continue;
      }
      
      // Determina se o produto deve ter configSabores padrão
      // Produtos tipo 'batatas' e 'simples' podem ter sabores próprios
      // Combos usam saboresPermitidos (já existente)
      // Não temos acesso direto às categorias aqui, mas podemos assumir:
      // Se tem quantidadeSabores/qtdSabores definido, é combo
      // Se não tem, pode ser batatas ou simples
      
      const ehCombo = produto.quantidadeSabores !== undefined || produto.qtdSabores !== undefined;
      
      if (!ehCombo) {
        // Produto tipo batatas ou simples - adiciona configSabores padrão
        updates[`produtos/${id}/configSabores`] = {
          obrigatorio: false,
          maxEscolhas: 1
        };
        atualizados++;
        console.log(`  ✅ ${produto.nome} (${id}) - configSabores adicionado`);
      } else {
        // Combo - mantém estrutura existente (saboresPermitidos)
        console.log(`  ℹ️ ${produto.nome} (${id}) - combo, mantém saboresPermitidos`);
      }
    }
    
    if (Object.keys(updates).length > 0) {
      console.log(`\n💾 Aplicando ${Object.keys(updates).length} atualizações...`);
      await produtosRef.update(updates);
      console.log('✅ Migração concluída com sucesso!');
    } else {
      console.log('\n✅ Nenhuma atualização necessária - todos os produtos já têm configSabores');
    }
    
    console.log(`\n📊 Resumo:`);
    console.log(`   - Total de produtos: ${total}`);
    console.log(`   - Atualizados: ${atualizados}`);
    console.log(`   - Já tinham config: ${jaTinhamConfig}`);
    console.log(`   - Combos (mantidos): ${total - atualizados - jaTinhamConfig}`);
    
  } catch (erro) {
    console.error('❌ Erro na migração:', erro);
    throw erro;
  }
}

// Executa automaticamente se estiver no console
if (typeof window !== 'undefined') {
  console.log('%c📋 Script de migração carregado.', 'color: #516e03; font-weight: bold; font-size: 14px;');
  console.log('%cExecute: migrarProdutosParaSabores()', 'color: #666; font-size: 12px;');
  window.migrarProdutosParaSabores = migrarProdutosParaSabores;
}

// Para execução via Node.js com firebase-admin (descomente e configure):
/*
const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: 'https://drako-house-default-rtdb.firebaseio.com'
});

migrarProdutosParaSabores().then(() => {
  console.log('Migração finalizada');
  process.exit(0);
}).catch(err => {
  console.error('Erro:', err);
  process.exit(1);
});
*/
