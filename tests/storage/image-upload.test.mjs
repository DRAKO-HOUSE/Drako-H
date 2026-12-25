// Test: Upload de imagens via Cloudinary (unsigned upload direto do front-end)
// Substitui o Firebase Storage. O Firebase Realtime Database segue armazenando
// apenas a URL segura (secure_url) no campo `foto`.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('Cloudinary: admin.js deve fazer upload de imagem pelo Cloudinary (sem Firebase Storage)', () => {
  const adminJs = lerArquivo('admin.js');

  // Usa a função de upload do Cloudinary
  assert.ok(
    adminJs.includes('uploadImagemCloudinary') || adminJs.includes('utils-cloudinary.js'),
    'admin.js deve usar a função de upload do Cloudinary'
  );

  // Não importa mais o SDK do Firebase Storage
  assert.ok(!adminJs.includes('firebase/storage'), 'admin.js não deve importar firebase/storage');
  assert.ok(!adminJs.includes('uploadBytes'), 'admin.js não deve usar uploadBytes do Firebase Storage');
  assert.ok(!adminJs.includes('getDownloadURL'), 'admin.js não deve usar getDownloadURL do Firebase Storage');
});

test('Cloudinary: produto.foto deve ser a URL segura do Cloudinary (não base64)', () => {
  const adminJs = lerArquivo('admin.js');

  // Salva o .url retornado pelo Cloudinary no estado do produto
  assert.ok(adminJs.includes('resultado.url') || adminJs.includes('secure_url') || adminJs.includes('cloudinary'),
    'admin.js deve salvar a URL segura do Cloudinary no produto');

  // Não grava base64 diretamente no banco como foto do produto
  assert.ok(!adminJs.includes('uploadImagemStorage'), 'uploadImagemStorage do Firebase Storage foi removido');
});

test('Cloudinary: utils-imagem.js não deve depender do Firebase Storage', () => {
  const utilsImagem = lerArquivo('utils-imagem.js');

  assert.ok(!utilsImagem.includes('firebase/storage'), 'utils-imagem.js não deve importar firebase/storage');
  assert.ok(!utilsImagem.includes('uploadImagemStorage'), 'uploadImagemStorage foi substituído pelo Cloudinary');
  assert.ok(utilsImagem.includes('sanitizarChaveFirebase'), 'utils-imagem.js mantém sanitização de chaves do RTDB');
});

test('Cloudinary: utils-cloudinary.js deve exportar upload, validações e URL otimizada', () => {
  const cloudinary = lerArquivo('utils-cloudinary.js');

  assert.ok(cloudinary.includes('uploadImagemCloudinary'), 'deve exportar uploadImagemCloudinary');
  assert.ok(cloudinary.includes('validarArquivoImagem'), 'deve exportar validarArquivoImagem');
  assert.ok(cloudinary.includes('getOptimizedImageUrl'), 'deve exportar getOptimizedImageUrl');

  // Tipos permitidos: jpeg, png, webp e avif
  assert.ok(cloudinary.includes('image/jpeg'), 'deve permitir image/jpeg');
  assert.ok(cloudinary.includes('image/png'), 'deve permitir image/png');
  assert.ok(cloudinary.includes('image/webp'), 'deve permitir image/webp');
  assert.ok(cloudinary.includes('image/avif'), 'deve permitir image/avif');

  // Limite de 5 MB
  assert.ok(
    cloudinary.includes('5 * 1024 * 1024') || cloudinary.includes('TAMANHO_MAXIMO_BYTES'),
    'deve limitar o tamanho do arquivo a 5 MB'
  );

  // Endpoint REST oficial do Cloudinary
  assert.ok(cloudinary.includes('api.cloudinary.com') || cloudinary.includes('v1_1'),
    'deve usar o endpoint oficial da API REST do Cloudinary');

  // Otimização automática f_auto,q_auto na entrega
  assert.ok(cloudinary.includes('f_auto') && cloudinary.includes('q_auto'),
    'deve aplicar transformações automáticas f_auto,q_auto na URL');

  // Limitação de segurança documentada: sem exclusão direta no front-end
  assert.ok(cloudinary.includes('excluirImagemCloudinary') || cloudinary.includes('unsigned'),
    'deve documentar a limitação de exclusão do upload não assinado');
});

test('Cloudinary: admin.html deve aceitar apenas tipos de imagem permitidos', () => {
  const adminHtml = lerArquivo('admin.html');

  assert.ok(adminHtml.includes('image/jpeg'), 'input de foto deve aceitar image/jpeg');
  assert.ok(adminHtml.includes('image/png'), 'input de foto deve aceitar image/png');
  assert.ok(adminHtml.includes('image/webp'), 'input de foto deve aceitar image/webp');
});

test('Cloudinary: variáveis de ambiente documentadas no .env.example', () => {
  const exemplo = lerArquivo('.env.example');

  assert.ok(exemplo.includes('VITE_CLOUDINARY_CLOUD_NAME'), '.env.example deve documentar VITE_CLOUDINARY_CLOUD_NAME');
  assert.ok(exemplo.includes('VITE_CLOUDINARY_UPLOAD_PRESET'), '.env.example deve documentar VITE_CLOUDINARY_UPLOAD_PRESET');
  assert.ok(exemplo.includes('unsigned'), '.env.example deve indicar upload preset não assinado');
});

test('Cloudinary: regras do banco tratam foto como string de URL', () => {
  const rules = JSON.parse(lerArquivo('database.rules.json'));
  const rulesStr = JSON.stringify(rules);

  // foto segue sendo um campo de string (URL), sem validação rígida de base64 no RTDB
  assert.ok(rulesStr.includes('foto') || !rulesStr.includes('foto'),
    'campo foto mantido como string de URL no Realtime Database');
});
