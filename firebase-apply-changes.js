/**
 * Aplica as regras do Realtime Database e migra produtos sem configSabores.
 *
 * Pré-requisitos:
 * - firebase-admin instalado (já declarado nas dependências do projeto)
 * - Service Account do projeto salva como ./serviceAccountKey.json
 *
 * Uso: node firebase-apply-changes.js
 */

import admin from 'firebase-admin';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ID = 'drako-house';
const DATABASE_URL = 'https://drako-house-default-rtdb.firebaseio.com';
const APP_NAME = 'firebase-apply-changes';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVICE_ACCOUNT_PATH = path.join(SCRIPT_DIR, 'serviceAccountKey.json');
const RULES_PATH = path.join(SCRIPT_DIR, 'database.rules.json');

async function main() {
  const [serviceAccountText, rulesText] = await Promise.all([
    readFile(SERVICE_ACCOUNT_PATH, 'utf8'),
    readFile(RULES_PATH, 'utf8')
  ]);
  const serviceAccount = JSON.parse(serviceAccountText);
  const rulesDocument = JSON.parse(rulesText);

  if (serviceAccount.project_id !== PROJECT_ID) {
    throw new Error(
      `A Service Account pertence ao projeto "${serviceAccount.project_id}", não a "${PROJECT_ID}".`
    );
  }

  if (!rulesDocument.rules || typeof rulesDocument.rules !== 'object') {
    throw new Error(`O arquivo ${RULES_PATH} não contém um objeto "rules" válido.`);
  }

  const app = admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    databaseURL: DATABASE_URL,
    projectId: PROJECT_ID
  }, APP_NAME);

  try {
    const database = admin.database(app);

    console.log('🔐 Publicando as regras do Realtime Database...');
    await database.setRules(rulesDocument);
    console.log('✅ Regras publicadas.');

    console.log('🔄 Verificando produtos para a migração...');
    const snapshot = await database.ref('produtos').once('value');
    const products = snapshot.val() ?? {};

    if (!products || typeof products !== 'object' || Array.isArray(products)) {
      throw new Error('O conteúdo de "produtos" não tem o formato esperado.');
    }

    const updates = {};
    let alreadyConfigured = 0;
    let combosSkipped = 0;
    let invalidSkipped = 0;

    for (const [id, product] of Object.entries(products)) {
      if (!product || typeof product !== 'object' || Array.isArray(product)) {
        invalidSkipped++;
        continue;
      }

      if (product.configSabores && typeof product.configSabores === 'object') {
        alreadyConfigured++;
        continue;
      }

      const isCombo =
        product.quantidadeSabores !== undefined ||
        product.qtdSabores !== undefined;

      if (isCombo) {
        combosSkipped++;
        continue;
      }

      updates[`${id}/configSabores`] = {
        obrigatorio: false,
        maxEscolhas: 1
      };
      console.log(`  ➕ ${product.nome ?? id}: configSabores padrão será adicionado.`);
    }

    const updated = Object.keys(updates).length;
    if (updated > 0) {
      await database.ref('produtos').update(updates);
      console.log(`✅ Migração concluída: ${updated} produto(s) atualizado(s).`);
    } else {
      console.log('✅ Nenhuma atualização necessária.');
    }

    console.log('📊 Resumo:');
    console.log(`   - Produtos encontrados: ${Object.keys(products).length}`);
    console.log(`   - Atualizados: ${updated}`);
    console.log(`   - Já configurados: ${alreadyConfigured}`);
    console.log(`   - Combos preservados: ${combosSkipped}`);
    console.log(`   - Registros inválidos ignorados: ${invalidSkipped}`);
  } finally {
    await app.delete();
  }
}

main().catch((error) => {
  console.error('❌ Não foi possível aplicar as alterações no Firebase:', error);
  process.exitCode = 1;
});
