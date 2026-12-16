import test from 'node:test';
import assert from 'node:assert/strict';
import { criarHandlerCliente } from '../../api/cliente.js';

function criarAdminFake(identidade, dados = {}) {
  const estado = { dados, consultas: [] };
  const firebaseAdmin = {
    apps: [],
    credential: { cert: conta => conta },
    initializeApp() { this.apps.push({}); },
    auth() {
      return { verifyIdToken: async token => {
        assert.equal(token, 'token-valido');
        return identidade;
      } };
    },
    database() {
      return {
        ref(caminho) {
          estado.consultas.push(caminho);
          return {
            once: async () => ({ val: () => estado.dados[caminho] || null }),
            set: async valor => { estado.dados[caminho] = valor; }
          };
        }
      };
    }
  };
  return { firebaseAdmin, estado };
}

async function chamarHandler(handler, { method = 'POST', headers = {}, body } = {}) {
  const resposta = {
    headers: {},
    statusCode: 0,
    status(codigo) { this.statusCode = codigo; return this; },
    setHeader(nome, valor) { this.headers[nome] = valor; },
    json(conteudo) { this.conteudo = conteudo; return this; },
    end() { this.finalizado = true; return this; }
  };
  await handler({ method, headers, body, socket: { remoteAddress: '127.0.0.1' } }, resposta);
  return resposta;
}

const contaServico = JSON.stringify({ project_id: 'drako-house', private_key: 'chave-de-teste' });

test('API clientes exige ID token de telefone verificado', async () => {
  const { firebaseAdmin } = criarAdminFake({
    uid: 'cliente-1',
    phone_number: '+5574999887766',
    firebase: { sign_in_provider: 'phone' }
  });
  const handler = criarHandlerCliente({
    admin: firebaseAdmin,
    env: { FIREBASE_SERVICE_ACCOUNT: contaServico, FIREBASE_DATABASE_URL: 'https://db.example.test', NODE_ENV: 'test' }
  });

  const semToken = await chamarHandler(handler, { body: { acao: 'consultar' } });
  assert.equal(semToken.statusCode, 401);

  const origemNegada = await chamarHandler(handler, {
    headers: { origin: 'https://site-desconhecido.example', authorization: 'Bearer token-valido' },
    body: { acao: 'consultar' }
  });
  assert.equal(origemNegada.statusCode, 403);
});

test('API clientes consulta apenas o registro associado ao telefone verificado', async () => {
  const { firebaseAdmin, estado } = criarAdminFake({
    uid: 'cliente-2',
    phone_number: '+5574999887766',
    firebase: { sign_in_provider: 'phone' }
  }, {
    'clientes/74999887766': { nome: 'Cliente Verificado', telefone: '74999887766' }
  });
  const handler = criarHandlerCliente({
    admin: firebaseAdmin,
    env: { FIREBASE_SERVICE_ACCOUNT: contaServico, FIREBASE_DATABASE_URL: 'https://db.example.test', NODE_ENV: 'test' }
  });
  const resposta = await chamarHandler(handler, {
    headers: { authorization: 'Bearer token-valido' },
    body: { acao: 'consultar' }
  });

  assert.equal(resposta.statusCode, 200);
  assert.equal(resposta.conteudo.cliente.nome, 'Cliente Verificado');
  assert.deepEqual(estado.consultas, ['clientes/74999887766']);
});

test('API clientes valida os dados antes de gravar e usa o telefone verificado', async () => {
  const { firebaseAdmin, estado } = criarAdminFake({
    uid: 'cliente-3',
    phone_number: '+5574999887766',
    firebase: { sign_in_provider: 'phone' }
  });
  const handler = criarHandlerCliente({
    admin: firebaseAdmin,
    env: { FIREBASE_SERVICE_ACCOUNT: contaServico, FIREBASE_DATABASE_URL: 'https://db.example.test', NODE_ENV: 'test' }
  });

  const invalida = await chamarHandler(handler, {
    headers: { authorization: 'Bearer token-valido' },
    body: { acao: 'salvar', cliente: { nome: 'Teste', telefone: '74900000000' } }
  });
  assert.equal(invalida.statusCode, 400);
  assert.equal(estado.dados['clientes/74999887766'], undefined);

  const salva = await chamarHandler(handler, {
    headers: { authorization: 'Bearer token-valido', origin: 'http://localhost:3000' },
    body: {
      acao: 'salvar',
      cliente: { nome: 'Cliente Verificado', endereco: 'Rua A', numero: '10', bairro: 'Centro', referencia: '' }
    }
  });
  assert.equal(salva.statusCode, 200);
  assert.equal(estado.dados['clientes/74999887766'].telefone, '74999887766');
  assert.equal(estado.dados['clientes/74999887766'].endereco, 'Rua A');
});

test('API clientes rejeita autenticação que não seja por telefone', async () => {
  const { firebaseAdmin } = criarAdminFake({
    uid: 'admin-1',
    phone_number: '+5574999887766',
    firebase: { sign_in_provider: 'password' }
  });
  const handler = criarHandlerCliente({
    admin: firebaseAdmin,
    env: { FIREBASE_SERVICE_ACCOUNT: contaServico, FIREBASE_DATABASE_URL: 'https://db.example.test', NODE_ENV: 'test' }
  });
  const resposta = await chamarHandler(handler, {
    headers: { authorization: 'Bearer token-valido' },
    body: { acao: 'consultar' }
  });

  assert.equal(resposta.statusCode, 403);
});
