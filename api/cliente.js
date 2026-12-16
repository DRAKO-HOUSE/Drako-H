import admin from 'firebase-admin';

const ORIGENS_PERMITIDAS = new Set([
  'https://drako-house.vercel.app',
  'https://drako-house.github.io'
]);
const LIMITES_CAMPOS = {
  nome: 120,
  endereco: 200,
  numero: 20,
  bairro: 60,
  referencia: 200
};
const LIMITE_REQUISICOES = 20;
const JANELA_LIMITE_MS = 60 * 1000;
const requisicoesRecentes = new Map();

function normalizarTelefone(telefone) {
  const digitos = String(telefone || '').replace(/\D/g, '');
  const local = digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)
    ? digitos.slice(2)
    : digitos;
  return /^\d{10,13}$/.test(local) ? local : '';
}

function limitarRequisicoes(chave) {
  const agora = Date.now();
  if (requisicoesRecentes.size > 1000) {
    for (const [chaveAntiga, registroAntigo] of requisicoesRecentes) {
      if (agora - registroAntigo.inicio >= JANELA_LIMITE_MS) {
        requisicoesRecentes.delete(chaveAntiga);
      }
    }
  }
  const registro = requisicoesRecentes.get(chave);
  if (!registro || agora - registro.inicio >= JANELA_LIMITE_MS) {
    requisicoesRecentes.set(chave, { inicio: agora, quantidade: 1 });
    return true;
  }
  registro.quantidade++;
  return registro.quantidade <= LIMITE_REQUISICOES;
}

function inicializarFirebaseAdmin(firebaseAdmin, ambiente) {
  if (firebaseAdmin.apps.length) {return;}

  const contaServicoRaw = ambiente.FIREBASE_SERVICE_ACCOUNT;
  const databaseURL = ambiente.FIREBASE_DATABASE_URL;
  if (!contaServicoRaw || !databaseURL) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT e FIREBASE_DATABASE_URL são obrigatórias.');
  }

  let contaServico;
  try {
    contaServico = JSON.parse(contaServicoRaw);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT deve conter JSON válido.');
  }

  firebaseAdmin.initializeApp({
    credential: firebaseAdmin.credential.cert(contaServico),
    databaseURL
  });
}

function validarCliente(cliente) {
  if (!cliente || typeof cliente !== 'object' || Array.isArray(cliente)) {
    return 'Dados do cliente inválidos.';
  }

  const camposPermitidos = new Set(Object.keys(LIMITES_CAMPOS));
  if (Object.keys(cliente).some(campo => !camposPermitidos.has(campo))) {
    return 'Os dados enviados contêm campos não permitidos.';
  }
  if (typeof cliente.nome !== 'string' || !cliente.nome.trim() || cliente.nome.trim().length > LIMITES_CAMPOS.nome) {
    return 'Informe um nome válido com até 120 caracteres.';
  }
  for (const [campo, limite] of Object.entries(LIMITES_CAMPOS)) {
    if (campo === 'nome') {continue;}
    if (cliente[campo] !== undefined && (typeof cliente[campo] !== 'string' || cliente[campo].length > limite)) {
      return `O campo ${campo} deve ser um texto com até ${limite} caracteres.`;
    }
  }
  return '';
}

export function criarHandlerCliente(dependencias = {}) {
  const firebaseAdmin = dependencias.admin || admin;
  const ambiente = dependencias.env || process.env;

  return async function handler(req, res) {
    const origem = req.headers.origin;
    const origensPermitidas = new Set(ORIGENS_PERMITIDAS);
    if (ambiente.NODE_ENV !== 'production') {
      origensPermitidas.add('http://localhost:3000');
      origensPermitidas.add('http://localhost:4174');
      origensPermitidas.add('http://127.0.0.1:3000');
      origensPermitidas.add('http://127.0.0.1:4174');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (origem && !origensPermitidas.has(origem)) {
      return res.status(403).json({ erro: 'Origem não permitida.' });
    }
    if (origem) {
      res.setHeader('Access-Control-Allow-Origin', origem);
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {return res.status(204).end();}
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      return res.status(405).json({ erro: 'Método não permitido.' });
    }

    const tokenCabecalho = req.headers.authorization || '';
    const token = tokenCabecalho.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) {return res.status(401).json({ erro: 'Autenticação obrigatória.' });}

    try {
      inicializarFirebaseAdmin(firebaseAdmin, ambiente);
    } catch (erro) {
      console.error('[ERRO_INIT_API_CLIENTE]', erro.message);
      return res.status(500).json({ erro: 'Erro interno de configuração do servidor.' });
    }

    let identidade;
    try {
      identidade = await firebaseAdmin.auth().verifyIdToken(token);
    } catch {
      return res.status(401).json({ erro: 'Sessão inválida. Verifique seu telefone novamente.' });
    }

    if (identidade.firebase?.sign_in_provider !== 'phone' || !identidade.phone_number) {
      return res.status(403).json({ erro: 'Confirme a posse do telefone por SMS antes de continuar.' });
    }
    const telefone = normalizarTelefone(identidade.phone_number);
    if (!telefone) {return res.status(403).json({ erro: 'O telefone verificado não é válido.' });}

    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
    if (!limitarRequisicoes(`${ip}:${identidade.uid}`)) {
      return res.status(429).json({ erro: 'Muitas tentativas. Aguarde um minuto e tente novamente.' });
    }

    let corpo = req.body;
    if (typeof corpo === 'string') {
      try {
        corpo = JSON.parse(corpo);
      } catch {
        return res.status(400).json({ erro: 'Corpo JSON inválido.' });
      }
    }
    const acao = corpo?.acao;
    if (acao !== 'consultar' && acao !== 'salvar') {
      return res.status(400).json({ erro: 'Ação inválida.' });
    }

    try {
      const referencia = firebaseAdmin.database().ref(`clientes/${telefone}`);

      if (acao === 'consultar') {
        const snapshot = await referencia.once('value');
        return res.status(200).json({ cliente: snapshot.val() || null });
      }

      const erroValidacao = validarCliente(corpo.cliente);
      if (erroValidacao) {return res.status(400).json({ erro: erroValidacao });}

      const anterior = (await referencia.once('value')).val() || {};
      const dados = { nome: corpo.cliente.nome.trim(), telefone, atualizadoEm: Date.now() };
      for (const campo of Object.keys(LIMITES_CAMPOS).filter(campo => campo !== 'nome')) {
        dados[campo] = corpo.cliente[campo] ?? anterior[campo] ?? '';
      }
      await referencia.set(dados);
      return res.status(200).json({ cliente: dados });
    } catch (erro) {
      console.error('[ERRO_API_CLIENTE]', erro.message);
      return res.status(500).json({ erro: 'Não foi possível acessar os dados do cliente.' });
    }
  };
}

export default criarHandlerCliente();
