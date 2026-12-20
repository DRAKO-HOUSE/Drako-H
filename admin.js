// Painel do restaurante: autenticação, dados em tempo real e telas das abas.
import { auth, db } from './firebase-config.js';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { ref, get, set, update, remove, push, onValue, onChildAdded, onChildChanged, onChildRemoved,
  query, orderByChild, limitToFirst, limitToLast, startAt, endAt } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } 
  from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js';
import { el, formatarPreco, somenteDigitos, formatarDataHora, toast, comCarregamento, lerLocal, gravarLocal } from './utils.js';
import { uploadImagemStorage } from './utils-imagem.js';
import * as impressora from './printer.js';
import { inicializarAbaAparencia } from './aparencia-admin.js';
import { iniciarPush } from './push.js';

const STATUS = ['Novo', 'Em preparo', 'Saiu para entrega', 'Entregue', 'Cancelado'];
const NOMES_TIPO = { batatas: 'Tamanhos M/G + adicionais', combos: 'Combo com sabores', simples: 'Preço único' };
const CHAVE_PREFS = 'drako_impressora_v1';
const $ = (id) => document.getElementById(id);

const estado = {
  categorias: {}, produtos: {}, sabores: {}, adicionais: {}, bairros: {}, clientes: {},
  entrega: { cobrarTaxa: true, modo: 'bairro', taxaUnica: 0 },
  restaurante: {},
  pedidos: new Map(),
  cancelar: [],                 // funções para remover os listeners ao sair
  painelAtivo: false,
  impressos: new Set(),         // ids já impressos automaticamente
  fotoProduto: '',
  saboresRecemCriados: new Set(),
  saboresProdutoRecemCriados: new Set(), // para sabores do produto (não combo)
  prefs: { colunas: 32, auto: false, ...lerLocal(CHAVE_PREFS, {}) },
  // Paginação de clientes
  clientesPaginacao: {
    limite: 50,
    cursorInicio: null,         // key do primeiro item da página atual
    cursorFim: null,            // key do último item da página atual
    paginaAtual: 1,
    totalItens: 0,
    temMais: false
  }
};

// ---------- Mensagens de erro ----------

function traduzirErroAuth(codigo) {
  const mapa = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
    'auth/network-request-failed': 'Sem conexão com a internet.'
  };
  return mapa[codigo] || 'Não foi possível entrar. Tente novamente.';
}

function traduzirErroBanco(erro) {
  console.error('[ERRO_BANCO_ADMIN]', erro?.code, erro?.message);
  return /permission_denied/i.test(`${erro?.code} ${erro?.message}`)
    ? 'Sem permissão. Publique as regras atualizadas de database.rules.json no Firebase e confira se esta conta está em admins.'
    : 'Não foi possível concluir. Verifique a conexão e tente de novo.';
}

// Executa uma gravação com loading no botão e toast de sucesso/erro.
async function gravar(botao, operacao, mensagemOk) {
  try {
    await comCarregamento(botao, operacao);
    toast(mensagemOk);
    return true;
  } catch (erro) {
    toast(traduzirErroBanco(erro), 'erro');
    return false;
  }
}

// ---------- Autenticação ----------

function mostrarTela(nome) {
  $('tela-login').hidden = nome !== 'login';
  $('tela-painel').hidden = nome !== 'painel';
}

function mostrarErroLogin(texto) {
  $('login-erro').textContent = texto;
  $('login-erro').hidden = !texto;
}

onAuthStateChanged(auth, async (usuario) => {
  if (!usuario) { pararPainel(); mostrarTela('login'); return; }
  try {
    // Verifica admin via Custom Claim (auth.token.admin) - mais rápido e permite revogação instantânea
    const tokenResult = await usuario.getIdTokenResult();
    if (!tokenResult.claims.admin) {
      await signOut(auth);
      mostrarErroLogin('Esta conta não tem acesso ao painel.');
      return;
    }
    const permissaoUid = await get(ref(db, `admins/${usuario.uid}`));
    if (permissaoUid.val() !== true) {
      await signOut(auth);
      mostrarErroLogin('Esta conta não está autorizada em admins/{uid}.');
      return;
    }
    $('email-logado').textContent = usuario.email;
    mostrarTela('painel');
    iniciarPainel();
    iniciarPush();
    if (window.location.hash === '#pedidos') {
      const btnAbaPedidos = document.querySelector('.adm-abas [data-aba="pedidos"]');
      if (btnAbaPedidos) {btnAbaPedidos.click();}
    }
  } catch (erro) {
    await signOut(auth);
    mostrarErroLogin(traduzirErroBanco(erro));
  }
});

$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarErroLogin('');
  const email = $('login-email').value.trim();
  const senha = $('login-senha').value;
  if (!email || !senha) { mostrarErroLogin('Informe o e-mail e a senha.'); return; }
  try {
    await comCarregamento(e.submitter, () => signInWithEmailAndPassword(auth, email, senha));
    $('login-senha').value = '';
  } catch (erro) {
    mostrarErroLogin(traduzirErroAuth(erro.code));
  }
});

$('btn-sair').addEventListener('click', () => signOut(auth));

// ---------- Ciclo de vida dos listeners ----------

function assinar(caminho, aoReceber, opcoesQuery = {}) {
  let queryRef = ref(db, caminho);
  if (opcoesQuery.limite) {
    queryRef = opcoesQuery.ordem === 'asc' 
      ? query(queryRef, orderByChild(opcoesQuery.ordenarPor || 'atualizadoEm'), limitToFirst(opcoesQuery.limite))
      : query(queryRef, orderByChild(opcoesQuery.ordenarPor || 'atualizadoEm'), limitToLast(opcoesQuery.limite));
  }
  if (opcoesQuery.inicioEm) {
    queryRef = query(queryRef, orderByChild(opcoesQuery.ordenarPor || 'atualizadoEm'), startAt(opcoesQuery.inicioEm));
  }
  if (opcoesQuery.fimEm) {
    queryRef = query(queryRef, orderByChild(opcoesQuery.ordenarPor || 'atualizadoEm'), endAt(opcoesQuery.fimEm));
  }
  const cancelar = onValue(queryRef, (s) => aoReceber(s.val()),
    () => toast(`Não foi possível carregar "${caminho}".`, 'erro'));
  estado.cancelar.push(cancelar);
  return queryRef;
}

function iniciarPainel() {
  if (estado.painelAtivo) {return;}
  estado.painelAtivo = true;
  assinar('categorias', (v) => {
    estado.categorias = v || {};
    renderCategorias();
    renderSelectCategoria();
    renderProdutos();
    renderCombos();
    renderSaboresComboCheckboxes();
  });
  assinar('produtos', (v) => {
    estado.produtos = v || {};
    renderProdutos();
    renderCombos();
    renderCategorias();
    renderSaboresComboCheckboxes();
  });
  assinar('sabores', (v) => {
    estado.sabores = v || {};
    renderCombos();
    renderSaboresComboCheckboxes();
  });
  assinar('adicionais', (v) => { estado.adicionais = v || {}; renderAdicionais(); });
  assinar('bairros', (v) => {
    estado.bairros = v || {};
    renderBairros();
    renderDatalistBairrosClientes();
  });
  // Clientes com paginação (limitToLast 50)
  const clientesQuery = query(ref(db, 'clientes'), orderByChild('atualizadoEm'), limitToLast(50));
  const cancelarClientes = onValue(clientesQuery, (s) => {
    const dados = s.val() || {};
    estado.clientes = dados;
    // Atualiza estado de paginação
    const chaves = Object.keys(dados).sort((a, b) => (dados[b].atualizadoEm || 0) - (dados[a].atualizadoEm || 0));
    estado.clientesPaginacao.totalItens = chaves.length;
    estado.clientesPaginacao.cursorInicio = chaves[0] || null;
    estado.clientesPaginacao.cursorFim = chaves[chaves.length - 1] || null;
    estado.clientesPaginacao.temMais = chaves.length >= 50;
    renderClientes();
  }, () => toast('Não foi possível carregar clientes.', 'erro'));
  estado.cancelar.push(cancelarClientes);
  assinar('configuracoes/entrega', (v) => { if (v) {estado.entrega = v;} renderEntrega(); });
  assinar('configuracoes/restaurante', (v) => { estado.restaurante = v || {}; renderConfig(); });
  assinar('configuracoes/statusLoja', (v) => { atualizarBotoesStatusLoja(v !== false); });
  assinarPedidos();
  renderImpressora();
  inicializarAbaAparencia();
}

function pararPainel() {
  estado.cancelar.forEach(cancelar => cancelar());
  estado.cancelar = [];
  estado.painelAtivo = false;
  estado.pedidos.clear();
  estado.clientes = {};
  estado.sabores = {};
  estado.saboresRecemCriados.clear();
  if (impressora.impressoraConectada()) {impressora.desconectarImpressora();}
}

// ---------- Abas ----------

document.querySelector('.adm-abas').addEventListener('click', (e) => {
  const botao = e.target.closest('[data-aba]');
  if (!botao) {return;}
  document.querySelectorAll('.adm-abas [data-aba]').forEach(b => {
    b.classList.toggle('ativo', b === botao);
    b.setAttribute('aria-selected', String(b === botao));
  });
  document.querySelectorAll('[data-aba-conteudo]').forEach(s => { s.hidden = s.id !== `aba-${botao.dataset.aba}`; });
});

// ---------- Pedidos ----------

const opcoesCupom = () => ({ nomeRestaurante: estado.restaurante.nome || 'DRAKO HOUSE', colunas: estado.prefs.colunas });

let contextoSom = null;
function tocarSom() {
  try {
    contextoSom = contextoSom || new AudioContext();
    [880, 1175].forEach((freq, i) => {
      const osc = contextoSom.createOscillator();
      const ganho = contextoSom.createGain();
      osc.frequency.value = freq;
      osc.connect(ganho); ganho.connect(contextoSom.destination);
      const inicio = contextoSom.currentTime + i * 0.2;
      ganho.gain.setValueAtTime(0.25, inicio);
      osc.start(inicio); osc.stop(inicio + 0.18);
    });
  } catch { /* navegador sem áudio liberado: só o aviso visual aparece */ }
}

async function assinarPedidos() {
  const consulta = query(ref(db, 'pedidos'), orderByChild('criadoEm'), limitToLast(200));
  try {
    const inicial = await get(consulta);
    if (!estado.painelAtivo) {return;}
    inicial.forEach(f => estado.pedidos.set(f.key, { id: f.key, ...f.val() }));
    renderPedidos();
  } catch (erro) {
    $('lista-pedidos').replaceChildren(el('p', { className: 'adm-vazio', text: traduzirErroBanco(erro) }));
    return;
  }
  // Pedidos que já existiam ao abrir a página não tocam som nem imprimem.
  const existentes = new Set(estado.pedidos.keys());
  estado.cancelar.push(onChildAdded(consulta, (f) => {
    if (existentes.has(f.key)) {return;}
    const pedido = { id: f.key, ...f.val() };
    estado.pedidos.set(f.key, pedido);
    renderPedidos();
    aoChegarPedidoNovo(pedido);
  }));
  estado.cancelar.push(onChildChanged(consulta, (f) => { estado.pedidos.set(f.key, { id: f.key, ...f.val() }); renderPedidos(); }));
  estado.cancelar.push(onChildRemoved(consulta, (f) => { estado.pedidos.delete(f.key); renderPedidos(); }));
}

function aoChegarPedidoNovo(pedido) {
  tocarSom();
  toast(`Novo pedido #${pedido.codigo || ''}`);
  const pode = estado.prefs.auto && impressora.impressoraConectada() && pedido.status === 'Novo' && !estado.impressos.has(pedido.id);
  if (!pode) {return;}
  estado.impressos.add(pedido.id); // marca antes de imprimir para nunca duplicar
  impressora.imprimirPedido(pedido, opcoesCupom()).catch(() => toast(`Falha ao imprimir o pedido #${pedido.codigo}.`, 'erro'));
}

async function mudarStatus(pedido, status, botao) {
  if (status === 'Cancelado' && !confirm(`Cancelar o pedido #${pedido.codigo}?`)) {return;}
  const agora = Date.now();
  // Atualiza o pedido completo e a cópia pública (usada por "Meus pedidos") de uma só vez.
  await gravar(botao, () => update(ref(db), {
    [`pedidos/${pedido.id}/status`]: status,
    [`pedidos/${pedido.id}/atualizadoEm`]: agora,
    [`pedidosStatus/${pedido.id}/codigo`]: pedido.codigo,
    [`pedidosStatus/${pedido.id}/criadoEm`]: pedido.criadoEm,
    [`pedidosStatus/${pedido.id}/tipo`]: pedido.tipo,
    [`pedidosStatus/${pedido.id}/total`]: pedido.total,
    [`pedidosStatus/${pedido.id}/status`]: status,
    [`pedidosStatus/${pedido.id}/atualizadoEm`]: agora
  }), `Pedido #${pedido.codigo}: ${status}`);
}

async function imprimirManual(pedido, botao) {
  try {
    await comCarregamento(botao, async () => {
      if (impressora.impressoraConectada()) {await impressora.imprimirPedido(pedido, opcoesCupom());}
      else {impressora.imprimirPeloNavegador(pedido, opcoesCupom());}
    });
  } catch { toast('Não foi possível imprimir. Reconecte na aba Impressora.', 'erro'); }
}

function cartaoPedido(p) {
  const itens = Array.isArray(p.itens) ? p.itens : Object.values(p.itens || {});
  const cliente = p.cliente || {};
  const botoesStatus = STATUS.filter(s => s !== p.status).map(s => {
    const botao = el('button', { type: 'button', text: s, className: s === 'Cancelado' ? 'perigo' : '' });
    botao.addEventListener('click', () => mudarStatus(p, s, botao));
    return botao;
  });
  const botaoImprimir = el('button', { type: 'button', text: '🖨️ Imprimir' });
  botaoImprimir.addEventListener('click', () => imprimirManual(p, botaoImprimir));
  const endereco = p.tipo === 'entrega'
    ? `${cliente.endereco || ''}, ${cliente.numero || ''} - ${cliente.bairro || ''}` : 'Retirada no local';
  return el('article', { className: 'adm-item adm-pedido' },
    el('div', { className: 'adm-pedido-topo' },
      el('strong', { text: `#${p.codigo || ''} • ${formatarDataHora(p.criadoEm)}` }),
      el('span', { className: 'adm-status', text: p.status, 'data-status': p.status })),
    el('div', { text: `${cliente.nome || ''} • ${cliente.telefone || ''}` }),
    el('small', { text: endereco }),
    el('ul', {}, itens.map(i => el('li', { text: `${i.qtd}x ${i.nome}${i.observacao ? ` (${i.observacao})` : ''}` }))),
    el('strong', { text: `${formatarPreco(p.total)} • ${p.pagamento || ''}` }),
    el('div', { className: 'adm-acoes' }, ...botoesStatus, botaoImprimir));
}

function renderPedidos() {
  const lista = [...estado.pedidos.values()].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  $('lista-pedidos').replaceChildren(...(lista.length ? lista.map(cartaoPedido)
    : [el('p', { className: 'adm-vazio', text: 'Nenhum pedido ainda.' })]));
  const novos = lista.filter(p => p.status === 'Novo').length;
  $('badge-novos').textContent = novos;
  $('badge-novos').hidden = novos === 0;
}

// ---------- Utilidades de lista ----------

const vazio = (texto) => [el('p', { className: 'adm-vazio', text: texto })];
const nomeCategoria = (id) => estado.categorias[id]?.nome || 'Sem categoria';
const categoriasOrdenadas = () =>
  Object.entries(estado.categorias).sort(([, a], [, b]) => (a.ordem ?? 0) - (b.ordem ?? 0));

function formatarTelefone(digitos) {
  const d = somenteDigitos(digitos).slice(0, 13);
  if (d.length <= 2) {return d;}
  if (d.length <= 6) {return `(${d.slice(0, 2)}) ${d.slice(2)}`;}
  if (d.length <= 10) {return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;}
  if (d.length === 11) {return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;}
  return d;
}

function botaoAcao(texto, aoClicar, classe = '') {
  const botao = el('button', { type: 'button', text: texto, className: classe });
  botao.addEventListener('click', () => aoClicar(botao));
  return botao;
}

// ---------- Clientes ----------

function renderDatalistBairrosClientes() {
  const datalist = $('lista-bairros-clientes');
  if (!datalist) {return;}
  const nomes = Object.values(estado.bairros)
    .map(b => b?.nome)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  datalist.replaceChildren(...nomes.map(nome => el('option', { value: nome })));
}

function limparFormCliente() {
  $('form-cliente').reset();
  $('cli-telefone-original').value = '';
  $('form-cliente').hidden = true;
}

function abrirFormCliente(telefoneChave = '') {
  const cliente = telefoneChave ? estado.clientes[telefoneChave] : null;
  $('cli-telefone-original').value = cliente ? telefoneChave : '';
  $('cli-nome').value = cliente?.nome || '';
  $('cli-telefone').value = cliente ? formatarTelefone(cliente.telefone || telefoneChave) : '';
  $('cli-endereco').value = cliente?.endereco || '';
  $('cli-numero').value = cliente?.numero || '';
  $('cli-bairro').value = cliente?.bairro || '';
  $('cli-referencia').value = cliente?.referencia || '';
  $('titulo-cliente').textContent = cliente ? 'Editar cliente' : 'Novo cliente';
  $('form-cliente').hidden = false;
  $('form-cliente').scrollIntoView({ behavior: 'smooth' });
  $('cli-nome').focus();
}

$('btn-novo-cliente')?.addEventListener('click', () => abrirFormCliente());
$('btn-cancelar-cliente')?.addEventListener('click', limparFormCliente);
$('busca-clientes')?.addEventListener('input', () => renderClientes());
$('cli-telefone')?.addEventListener('input', (e) => {
  const digitos = somenteDigitos(e.target.value);
  e.target.value = digitos.length <= 11 ? formatarTelefone(digitos) : digitos.slice(0, 13);
});

$('form-cliente')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const telefoneOriginal = $('cli-telefone-original').value;
  const nome = $('cli-nome').value.trim();
  const telefone = somenteDigitos($('cli-telefone').value);
  const endereco = $('cli-endereco').value.trim();
  const numero = $('cli-numero').value.trim();
  const bairro = $('cli-bairro').value.trim();
  const referencia = $('cli-referencia').value.trim();

  if (!nome) {return toast('Informe o nome do cliente.', 'erro');}
  if (!/^\d{10,13}$/.test(telefone)) {return toast('Informe um telefone válido com DDD (10 a 13 dígitos).', 'erro');}

  if (telefoneOriginal && telefone !== telefoneOriginal && estado.clientes[telefone]) {
    if (!confirm(`Já existe outro cadastro com o telefone ${formatarTelefone(telefone)}. Deseja substituir?`)) {return;}
  }

  const dados = {
    nome,
    telefone,
    endereco,
    numero,
    bairro,
    referencia,
    atualizadoEm: Date.now()
  };

  const operacao = () => (telefoneOriginal && telefone !== telefoneOriginal)
    ? update(ref(db), { [`clientes/${telefone}`]: dados, [`clientes/${telefoneOriginal}`]: null })
    : set(ref(db, `clientes/${telefone}`), dados);

  if (await gravar(e.submitter, operacao, 'Cliente salvo!')) {limparFormCliente();}
});

function montarTextoEnderecoCliente(cliente) {
  const partesPrincipais = [cliente.endereco, cliente.numero ? `Nº ${cliente.numero}` : ''].filter(Boolean).join(', ');
  const comBairro = [partesPrincipais, cliente.bairro].filter(Boolean).join(' - ');
  return comBairro || 'Endereço não informado';
}

function cartaoCliente([telefoneChave, cliente]) {
  const digitos = somenteDigitos(cliente.telefone || telefoneChave);
  const linkWhats = digitos
    ? `https://wa.me/${digitos.length <= 11 ? `55${digitos}` : digitos}`
    : '';
  const enderecoTexto = montarTextoEnderecoCliente(cliente);

  return el('article', { className: 'adm-item adm-cliente-card' },
    el('div', { className: 'adm-item-info adm-cliente-meta' },
      el('strong', { text: cliente.nome || 'Sem nome' }),
      linkWhats
        ? el('a', {
            href: linkWhats,
            target: '_blank',
            rel: 'noopener',
            className: 'adm-cliente-link',
            text: `📱 ${formatarTelefone(digitos)}`
          })
        : el('small', { text: 'Telefone não informado' }),
      el('small', { text: `📍 ${enderecoTexto}` }),
      cliente.referencia ? el('small', { text: `📌 Ref: ${cliente.referencia}` }) : false,
      cliente.atualizadoEm ? el('small', { text: `Atualizado em ${formatarDataHora(cliente.atualizadoEm)}` }) : false),
    el('div', { className: 'adm-acoes' },
      botaoAcao('Editar', () => abrirFormCliente(telefoneChave)),
      botaoAcao('Excluir', (b) => confirm(`Excluir o cliente "${cliente.nome || formatarTelefone(telefoneChave)}"?`)
        && gravar(b, () => remove(ref(db, `clientes/${telefoneChave}`)), 'Cliente excluído.'), 'perigo')));
}

function renderClientes() {
  const container = $('lista-clientes');
  if (!container) {return;}

  const buscaTexto = ($('busca-clientes')?.value || '').trim().toLowerCase();
  const buscaDigitos = somenteDigitos(buscaTexto);

  const todos = Object.entries(estado.clientes)
    .filter(([, c]) => c && typeof c === 'object')
    .sort(([, a], [, b]) => (b.atualizadoEm || 0) - (a.atualizadoEm || 0)
      || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));

  const filtrados = todos.filter(([chave, c]) => {
    if (!buscaTexto) {return true;}
    const nome = String(c.nome || '').toLowerCase();
    const tel = somenteDigitos(c.telefone || chave);
    const bateNome = nome.includes(buscaTexto);
    const bateTel = buscaDigitos ? tel.includes(buscaDigitos) : false;
    return bateNome || bateTel;
  });

  const contador = $('contador-clientes');
  if (contador) {
    contador.textContent = buscaTexto
      ? `${filtrados.length} de ${todos.length} cliente${todos.length === 1 ? '' : 's'}`
      : `${todos.length} cliente${todos.length === 1 ? '' : 's'} cadastrado${todos.length === 1 ? '' : 's'}`;
  }

  // Renderiza lista de clientes
  container.replaceChildren(...(filtrados.length
    ? filtrados.map(cartaoCliente)
    : vazio(buscaTexto ? 'Nenhum cliente encontrado para esta busca.' : 'Nenhum cliente cadastrado ainda.')));

  // Renderiza controles de paginação
  renderClientesPaginacao();
}

function renderClientesPaginacao() {
  const pag = estado.clientesPaginacao;
  const container = $('lista-clientes');
  if (!container || !pag.temMais) {return;}

  // Remove paginação anterior se existir
  const paginacaoExistente = container.querySelector('.adm-paginacao');
  if (paginacaoExistente) {paginacaoExistente.remove();}

  const paginacaoDiv = el('div', { className: 'adm-paginacao', style: 'display: flex; justify-content: center; gap: 8px; margin-top: 16px; padding: 12px;' });
  
  const btnAnterior = el('button', { 
    type: 'button', 
    className: 'btn-secundario adm-btn-peq', 
    text: '← Anterior', 
    disabled: pag.paginaAtual <= 1,
    onclick: () => carregarPaginaClientes(pag.paginaAtual - 1)
  });
  
  const infoPagina = el('span', { 
    className: 'adm-paginacao-info', 
    style: 'align-self: center; color: #666;',
    text: `Página ${pag.paginaAtual} (${pag.totalItens} total)`
  });
  
  const btnProximo = el('button', { 
    type: 'button', 
    className: 'btn-secundario adm-btn-peq', 
    text: 'Próxima →', 
    disabled: !pag.temMais,
    onclick: () => carregarPaginaClientes(pag.paginaAtual + 1)
  });

  paginacaoDiv.append(btnAnterior, infoPagina, btnProximo);
  container.parentNode.appendChild(paginacaoDiv);
}

async function carregarPaginaClientes(pagina) {
  if (pagina < 1) {return;}
  
  const pag = estado.clientesPaginacao;
  pag.paginaAtual = pagina;
  
  // Carrega próxima página usando cursor
  try {
    const cursor = pagina > 1 ? pag.cursorFim : null;
    let queryRef = query(ref(db, 'clientes'), orderByChild('atualizadoEm'), limitToLast(50));
    
    if (cursor) {
      queryRef = query(queryRef, orderByChild('atualizadoEm'), endAt(cursor));
    }
    
    const snapshot = await get(queryRef);
    const dados = snapshot.val() || {};
    
    estado.clientes = { ...estado.clientes, ...dados };
    
    const chaves = Object.keys(dados).sort((a, b) => (dados[b].atualizadoEm || 0) - (dados[a].atualizadoEm || 0));
    pag.totalItens = chaves.length;
    pag.cursorInicio = chaves[0] || null;
    pag.cursorFim = chaves[chaves.length - 1] || null;
    pag.temMais = chaves.length >= 50;
    
    renderClientes();
  } catch (erro) {
    toast('Erro ao carregar página de clientes.', 'erro');
  }
}

// ---------- Produtos ----------

function renderSelectCategoria() {
  const atual = $('prod-categoria').value;
  $('prod-categoria').replaceChildren(el('option', { value: '', text: 'Escolha a categoria' }),
    ...categoriasOrdenadas().map(([id, c]) => el('option', { value: id, text: c.nome })));
  $('prod-categoria').value = estado.categorias[atual] ? atual : '';
  ajustarCamposProduto();
}

// Mostra só os campos que o tipo da categoria usa.
function ajustarCamposProduto() {
  const tipo = estado.categorias[$('prod-categoria').value]?.tipo || 'simples';
  const ehCombo = tipo === 'combos';
  const ehBatatas = tipo === 'batatas';
  const ehSimples = tipo === 'simples';
  // Sabores do produto aparecem para batatas e simples (não combos)
  const mostraSaboresProduto = ehBatatas || ehSimples;

  $('grupo-preco-g').hidden = !ehBatatas;
  $('grupo-sabores').hidden = !ehCombo;
  $('grupo-sabores-combo').hidden = !ehCombo;
  $('grupo-sabores-produto').hidden = !mostraSaboresProduto;
  $('rotulo-preco-m').textContent = ehBatatas ? 'Preço M (R$)' : 'Preço (R$)';
}
$('prod-categoria').addEventListener('change', ajustarCamposProduto);

// Lista todos os sabores cadastrados (sabores exclusivos de combo + produtos das categorias de batatas).
function obterSaboresCadastrados() {
  const saboresProprios = Object.entries(estado.sabores)
    .filter(([, s]) => s && s.nome)
    .map(([id, s]) => ({ id, nome: s.nome, disponivel: s.disponivel !== false, origem: 'sabor' }));

  const saboresBatatas = Object.entries(estado.produtos)
    .filter(([, prod]) => prod && estado.categorias[prod.categoria]?.tipo === 'batatas')
    .map(([id, prod]) => ({ id, nome: prod.nome, disponivel: prod.disponivel !== false, origem: 'produto' }));

  return [...saboresProprios, ...saboresBatatas]
    .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
}

// Renderiza as caixas de seleção de sabores permitidos para o combo.
function renderSaboresComboCheckboxes(idsSelecionados = null) {
  const container = $('lista-sabores-combo');
  if (!container) {return;}

  const selecionadosAtuais = idsSelecionados !== null
    ? new Set(idsSelecionados)
    : new Set(Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value));

  estado.saboresRecemCriados.forEach(id => selecionadosAtuais.add(id));

  const sabores = obterSaboresCadastrados();
  if (!sabores.length) {
    container.replaceChildren(el('p', {
      className: 'adm-dica',
      text: 'Nenhum sabor cadastrado ainda. Adicione um novo sabor acima para usar nos combos.'
    }));
    return;
  }

  container.replaceChildren(...sabores.map((sabor) => {
    const marcado = selecionadosAtuais.has(sabor.id);
    if (marcado) {estado.saboresRecemCriados.delete(sabor.id);}
    const rotulo = sabor.disponivel === false ? `${sabor.nome} (indisponível)` : sabor.nome;
    const caixa = el('input', { type: 'checkbox', name: 'sabor-combo', value: sabor.id, checked: marcado });
    const etiqueta = el('label', { className: `adm-check adm-sabor-check${sabor.disponivel === false ? ' adm-sabor-indisponivel' : ''}` },
      caixa,
      el('span', { text: rotulo }));

    if (sabor.origem !== 'sabor') {return etiqueta;}

    const btnPausar = el('button', {
      type: 'button',
      className: 'adm-sabor-btn',
      text: sabor.disponivel === false ? 'Ativar' : 'Pausar',
      onclick: () => gravar(btnPausar, () => set(ref(db, `sabores/${sabor.id}/disponivel`), sabor.disponivel === false), 'Sabor atualizado.')
    });
    const btnExcluir = el('button', {
      type: 'button',
      className: 'adm-sabor-btn perigo',
      text: '✕',
      title: `Excluir sabor "${sabor.nome}"`,
      'aria-label': `Excluir sabor ${sabor.nome}`,
      onclick: () => confirm(`Excluir o sabor "${sabor.nome}"?`)
        && gravar(btnExcluir, () => remove(ref(db, `sabores/${sabor.id}`)), 'Sabor excluído.')
    });

    return el('div', { className: 'adm-sabor-item' },
      etiqueta,
      el('div', { className: 'adm-sabor-acoes' }, btnPausar, btnExcluir));
  }));
}

// ==========================================================================
// SABORES DO PRODUTO (para produtos tipo batatas/simples - não combos)
// ==========================================================================

// Obtém os sabores do produto atual do estado (carregados do Firebase via listener)
function obterSaboresDoProduto(produtoId) {
  const produto = estado.produtos[produtoId];
  if (!produto || !produto.sabores) {return [];}
  return Object.entries(produto.sabores)
    .filter(([, s]) => s && s.nome)
    .map(([id, s]) => ({ id, nome: s.nome, acrescimo: s.acrescimo ?? 0, ativo: s.ativo !== false, ordem: s.ordem ?? 0 }))
    .sort((a, b) => a.ordem - b.ordem || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

// Renderiza a lista de sabores do produto (com edição inline, reordenação, exclusão)
function renderSaboresProduto(produtoId) {
  const container = $('lista-sabores-produto');
  if (!container) {return;}

  const sabores = obterSaboresDoProduto(produtoId);

  if (!sabores.length) {
    container.replaceChildren(el('p', {
      className: 'adm-dica',
      text: 'Nenhum sabor cadastrado para este produto. Adicione o primeiro sabor acima.'
    }));
    return;
  }

  container.replaceChildren(...sabores.map((sabor, index) => {
    const item = el('div', { className: 'adm-sabor-item-produto', 'data-sabor-id': sabor.id });

    // Drag handle para reordenação
    const dragHandle = el('span', { className: 'adm-sabor-drag', title: 'Arrastar para reordenar', text: '⋮⋮' });

    // Nome do sabor (editável)
    const inputNome = el('input', {
      type: 'text',
      className: 'adm-sabor-nome-input',
      value: sabor.nome,
      maxlength: 80,
      'aria-label': `Nome do sabor ${index + 1}`
    });
    inputNome.addEventListener('blur', () => salvarEdicaoSaborProduto(produtoId, sabor.id, { nome: inputNome.value.trim() }));
    inputNome.addEventListener('keydown', (e) => { if (e.key === 'Enter') {inputNome.blur();} });

    // Acréscimo (editável)
    const inputAcrescimo = el('input', {
      type: 'number',
      className: 'adm-sabor-acrescimo-input',
      value: String(sabor.acrescimo ?? 0),
      step: '0.01',
      min: '0',
      style: 'width: 90px;',
      'aria-label': `Acréscimo do sabor ${sabor.nome}`
    });
    inputAcrescimo.addEventListener('blur', () => {
      const val = parseFloat(inputAcrescimo.value) || 0;
      inputAcrescimo.value = val.toFixed(2);
      salvarEdicaoSaborProduto(produtoId, sabor.id, { acrescimo: val });
    });

    // Toggle ativo/esgotado
    const checkboxAtivo = el('input', {
      type: 'checkbox',
      className: 'adm-sabor-ativo-check',
      checked: sabor.ativo,
      'aria-label': `${sabor.ativo ? 'Desativar' : 'Ativar'} sabor ${sabor.nome}`
    });
    checkboxAtivo.addEventListener('change', () => salvarEdicaoSaborProduto(produtoId, sabor.id, { ativo: checkboxAtivo.checked }));

    const labelAtivo = el('label', { className: 'adm-check adm-sabor-ativo-label' },
      checkboxAtivo,
      el('span', { text: sabor.ativo ? 'Disponível' : 'Esgotado' }));

    // Botão excluir
    const btnExcluir = el('button', {
      type: 'button',
      className: 'adm-sabor-btn perigo',
      text: '✕',
      title: `Excluir sabor "${sabor.nome}"`,
      'aria-label': `Excluir sabor ${sabor.nome}`,
      onclick: () => confirm(`Excluir o sabor "${sabor.nome}"?`)
        && gravar(btnExcluir, () => remove(ref(db, `produtos/${produtoId}/sabores/${sabor.id}`)), 'Sabor excluído.')
    });

    item.append(dragHandle, inputNome, el('span', { className: 'adm-sabor-acrescimo-label', text: '+R$' }), inputAcrescimo, labelAtivo, btnExcluir);
    return item;
  }));

  // Inicializa drag-and-drop para reordenação
  inicializarDragDropSaboresProduto(produtoId);
}

async function salvarEdicaoSaborProduto(produtoId, saborId, campos) {
  const updates = {};
  Object.entries(campos).forEach(([chave, valor]) => {
    updates[`produtos/${produtoId}/sabores/${saborId}/${chave}`] = valor;
  });
  try {
    await update(ref(db), updates);
  } catch (erro) {
    toast('Erro ao salvar sabor: ' + traduzirErroBanco(erro), 'erro');
    // Re-render para voltar ao estado anterior
    renderSaboresProduto(produtoId);
  }
}

// Drag & Drop para reordenar sabores do produto
function inicializarDragDropSaboresProduto(produtoId) {
  const container = $('lista-sabores-produto');
  if (!container) {return;}

  let itemArrastrado = null;

  container.querySelectorAll('.adm-sabor-item-produto').forEach(item => {
    item.draggable = true;

    item.addEventListener('dragstart', (e) => {
      itemArrastrado = item;
      item.classList.add('arrastando');
      e.dataTransfer.effectAllowed = 'move';
    });

    item.addEventListener('dragend', () => {
      item.classList.remove('arrastando');
      itemArrastrado = null;
    });

    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const alvo = e.target.closest('.adm-sabor-item-produto');
      if (alvo && alvo !== itemArrastrado) {
        const rect = alvo.getBoundingClientRect();
        const meio = rect.top + rect.height / 2;
        if (e.clientY < meio) {
          alvo.parentNode.insertBefore(itemArrastrado, alvo);
        } else {
          alvo.parentNode.insertBefore(itemArrastrado, alvo.nextSibling);
        }
      }
    });

    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!itemArrastrado) {return;}

      // Coleta a nova ordem
      const itens = Array.from(container.querySelectorAll('.adm-sabor-item-produto'));
      const updates = {};
      itens.forEach((it, idx) => {
        const sid = it.dataset.saborId;
        if (sid) {updates[`produtos/${produtoId}/sabores/${sid}/ordem`] = idx;}
      });

      try {
        await update(ref(db), updates);
        toast('Ordem dos sabores atualizada!');
      } catch (erro) {
        toast('Erro ao reordenar: ' + traduzirErroBanco(erro), 'erro');
        renderSaboresProduto(produtoId); // volta ao estado anterior
      }
    });
  });
}

async function adicionarNovoSaborProduto() {
  const produtoId = $('prod-id').value;
  if (!produtoId) {return toast('Salve o produto primeiro antes de adicionar sabores.', 'erro');}

  const campoNome = $('novo-sabor-produto-nome');
  const campoAcrescimo = $('novo-sabor-produto-acrescimo');
  const campoAtivo = $('novo-sabor-produto-ativo');
  const botao = $('btn-adicionar-sabor-produto');

  const nome = campoNome?.value.trim() || '';
  const acrescimo = parseFloat(campoAcrescimo?.value) || 0;
  const ativo = campoAtivo?.checked !== false;

  if (!nome) {return toast('Digite o nome do sabor.', 'erro');}
  if (acrescimo < 0) {return toast('O acréscimo não pode ser negativo.', 'erro');}

  // Verifica duplicata no produto atual
  const saboresAtuais = obterSaboresDoProduto(produtoId);
  if (saboresAtuais.some(s => s.nome.toLowerCase() === nome.toLowerCase())) {
    return toast('Já existe um sabor com esse nome neste produto.', 'erro');
  }

  const novoId = push(ref(db, `produtos/${produtoId}/sabores`)).key;
  estado.saboresProdutoRecemCriados.add(novoId);

  const ordem = saboresAtuais.length; // adiciona no final
  const ok = await gravar(botao, () => set(ref(db, `produtos/${produtoId}/sabores/${novoId}`), {
    nome, acrescimo, ativo, ordem
  }), 'Sabor adicionado!');

  if (ok) {
    campoNome.value = '';
    campoAcrescimo.value = '0';
    campoAtivo.checked = true;
    campoNome.focus();
  } else {
    estado.saboresProdutoRecemCriados.delete(novoId);
  }
}

$('btn-adicionar-sabor-produto')?.addEventListener('click', adicionarNovoSaborProduto);
['novo-sabor-produto-nome', 'novo-sabor-produto-acrescimo'].forEach(id => {
  $(id)?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      adicionarNovoSaborProduto();
    }
  });
});

async function adicionarNovoSaborCombo() {
  const campoNome = $('novo-sabor-nome');
  const campoDesc = $('novo-sabor-desc');
  const botao = $('btn-adicionar-sabor');
  const nome = campoNome?.value.trim() || '';
  const descricao = campoDesc?.value.trim() || '';

  if (!nome) {return toast('Digite o nome do novo sabor.', 'erro');}
  const jaExiste = obterSaboresCadastrados().some(s => s.nome.trim().toLowerCase() === nome.toLowerCase());
  if (jaExiste) {return toast('Já existe um sabor cadastrado com esse nome.', 'erro');}

  const id = push(ref(db, 'sabores')).key;
  estado.saboresRecemCriados.add(id);
  const ok = await gravar(botao, () => set(ref(db, `sabores/${id}`), { nome, descricao, disponivel: true }), 'Sabor adicionado!');
  if (ok) {
    if (campoNome) {campoNome.value = '';}
    if (campoDesc) {campoDesc.value = '';}
    campoNome?.focus();
  } else {
    estado.saboresRecemCriados.delete(id);
  }
}

$('btn-adicionar-sabor')?.addEventListener('click', adicionarNovoSaborCombo);
['novo-sabor-nome', 'novo-sabor-desc'].forEach(id => {
  $(id)?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      adicionarNovoSaborCombo();
    }
  });
});

function alterarTodosSaboresCombo(marcar) {
  document.querySelectorAll('#lista-sabores-combo input[type="checkbox"]').forEach(cb => {
    cb.checked = marcar;
  });
}
$('btn-marcar-todos-sabores')?.addEventListener('click', () => alterarTodosSaboresCombo(true));
$('btn-desmarcar-todos-sabores')?.addEventListener('click', () => alterarTodosSaboresCombo(false));

// Storage SDK para injeção no upload compartilhado
const storageSDK = { getStorage, ref: storageRef, uploadBytes, getDownloadURL };

$('prod-foto').addEventListener('change', async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) {return;}
  try {
    estado.fotoProduto = await uploadImagemStorage(arquivo, { pasta: 'produtos' }, storageSDK);
    $('prod-preview').src = estado.fotoProduto;
    $('prod-preview').hidden = false;
    toast('Imagem enviada para o Storage!');
  } catch (erro) {
    console.error('[ERRO_UPLOAD_FOTO_PRODUTO]', erro?.code, erro?.message);
    toast(erro.message, 'erro');
  }
});

function limparFormProduto() {
  $('form-produto').reset();
  $('prod-id').value = '';
  $('prod-sabores').value = '2';
  $('prod-disponivel').checked = true;
  $('prod-sabor-obrigatorio').checked = false;
  $('prod-sabor-max-escolhas').value = '1';
  $('prod-preview').hidden = true;
  estado.fotoProduto = '';
  $('titulo-produto').textContent = 'Novo produto';
  $('btn-cancelar-produto').hidden = true;
  renderSaboresComboCheckboxes([]);
  renderSaboresProduto(''); // limpa lista de sabores do produto
  ajustarCamposProduto();
}
$('btn-cancelar-produto').addEventListener('click', limparFormProduto);

function editarProduto(id) {
  const p = estado.produtos[id];
  $('prod-id').value = id;
  $('prod-nome').value = p.nome || '';
  $('prod-desc').value = p.descricao || '';
  $('prod-categoria').value = p.categoria || '';
  $('prod-preco-m').value = p.precoM ?? '';
  $('prod-preco-g').value = p.precoG ?? '';
  const qtdSalva = parseInt(p.quantidadeSabores ?? p.qtdSabores, 10) === 1 ? '1' : '2';
  $('prod-sabores').value = qtdSalva;
  $('prod-disponivel').checked = p.disponivel !== false;
  $('prod-destaque').checked = !!p.destaque;
  // Configurações de sabores do produto
  $('prod-sabor-obrigatorio').checked = p.configSabores?.obrigatorio === true;
  $('prod-sabor-max-escolhas').value = String(p.configSabores?.maxEscolhas ?? 1);
  estado.fotoProduto = p.foto || '';
  $('prod-preview').src = estado.fotoProduto;
  $('prod-preview').hidden = !estado.fotoProduto;
  $('titulo-produto').textContent = 'Editar produto';
  $('btn-cancelar-produto').hidden = false;

  // Marca apenas os sabores salvos anteriormente em saboresPermitidos (combos).
  const temSaboresPermitidos = Array.isArray(p.saboresPermitidos)
    || (p.saboresPermitidos && typeof p.saboresPermitidos === 'object');
  const saboresSalvos = Array.isArray(p.saboresPermitidos)
    ? p.saboresPermitidos
    : (temSaboresPermitidos
      ? Object.values(p.saboresPermitidos)
      : obterSaboresCadastrados().filter(sabor => sabor.disponivel).map(sabor => sabor.id));
  renderSaboresComboCheckboxes(saboresSalvos);

  // Renderiza sabores do produto (batatas/simples)
  renderSaboresProduto(id);

  ajustarCamposProduto();
  $('form-produto').scrollIntoView({ behavior: 'smooth' });
}

$('form-produto').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('prod-nome').value.trim();
  const categoria = $('prod-categoria').value;
  const precoM = parseFloat($('prod-preco-m').value);
  const precoG = parseFloat($('prod-preco-g').value);
  if (!nome) {return toast('Informe o nome do produto.', 'erro');}
  if (!categoria) {return toast('Escolha uma categoria (crie uma na aba Categorias, se precisar).', 'erro');}
  if (!(precoM >= 0)) {return toast('Informe um preço válido (zero ou maior).', 'erro');}
  if (!estado.fotoProduto) {return toast('Escolha uma imagem para o produto.', 'erro');}

  const tipoCategoria = estado.categorias[categoria]?.tipo || 'simples';
  const ehCombo = tipoCategoria === 'combos';
  const ehBatatas = tipoCategoria === 'batatas';
  const ehSimples = tipoCategoria === 'simples';
  const mostraSaboresProduto = ehBatatas || ehSimples;

  const quantidadeSabores = parseInt($('prod-sabores').value, 10) === 1 ? 1 : 2;
  const saboresPermitidos = Array.from(document.querySelectorAll('#lista-sabores-combo input[type="checkbox"]:checked'))
    .map(cb => cb.value);

  // Configurações de sabores do produto
  const saborObrigatorio = $('prod-sabor-obrigatorio').checked;
  const maxEscolhas = parseInt($('prod-sabor-max-escolhas').value, 10) || 1;

  if (ehCombo) {
    if (saboresPermitidos.length === 0) {
      return toast('Marque pelo menos 1 sabor disponível neste combo.', 'erro');
    }
    if (quantidadeSabores === 2 && saboresPermitidos.length < 2) {
      return toast('Para combo com 2 sabores, marque pelo menos 2 sabores disponíveis.', 'erro');
    }
  }

  // Validações de sabores do produto
  if (mostraSaboresProduto) {
    const saboresProduto = obterSaboresDoProduto($('prod-id').value);
    const saboresAtivos = saboresProduto.filter(s => s.ativo);
    if (saborObrigatorio && saboresAtivos.length === 0) {
      return toast('Produto com sabor obrigatório precisa ter pelo menos 1 sabor ativo.', 'erro');
    }
    if (maxEscolhas > saboresAtivos.length) {
      return toast(`Máximo de escolhas (${maxEscolhas}) não pode exceder sabores ativos (${saboresAtivos.length}).`, 'erro');
    }
  }

  const id = $('prod-id').value || push(ref(db, 'produtos')).key;
  const dados = {
    nome, categoria, precoM, foto: estado.fotoProduto,
    descricao: $('prod-desc').value.trim(),
    precoG: precoG >= 0 ? precoG : precoM,
    disponivel: $('prod-disponivel').checked,
    destaque: $('prod-destaque').checked
  };
  if (ehCombo) {
    dados.quantidadeSabores = quantidadeSabores;
    dados.qtdSabores = quantidadeSabores;
    dados.saboresPermitidos = saboresPermitidos;
  } else {
    dados.quantidadeSabores = null;
    dados.qtdSabores = null;
    dados.saboresPermitidos = null;
  }
  dados.configSabores = mostraSaboresProduto ? { obrigatorio: saborObrigatorio, maxEscolhas } : null;
  if (await gravar(e.submitter, () => update(ref(db, `produtos/${id}`), dados), 'Produto salvo!')) {limparFormProduto();}
});

function linhaProduto([id, p]) {
  const foto = el('img', { src: p.foto || '', alt: '', loading: 'lazy' });
  // Indicador de sabores do produto
  let badgeSabores = null;
  if (p.sabores && Object.keys(p.sabores).length > 0) {
    const qtd = Object.values(p.sabores).filter(s => s && s.nome).length;
    const qtdAtivos = Object.values(p.sabores).filter(s => s && s.nome && s.ativo !== false).length;
    badgeSabores = el('span', { className: 'adm-badge-sabores', title: `${qtdAtivos} ativo(s) de ${qtd} sabor(es)` }, `🍽️ ${qtd}`);
  }
  return el('article', { className: 'adm-item' }, foto,
    el('div', { className: 'adm-item-info' },
      el('strong', { text: p.nome }),
      el('small', { text: `${nomeCategoria(p.categoria)} • ${formatarPreco(p.precoM)}${p.disponivel === false ? ' • INDISPONÍVEL' : ''}` }),
      badgeSabores),
    el('div', { className: 'adm-acoes' },
      botaoAcao(p.disponivel === false ? 'Ativar' : 'Pausar', (b) =>
        gravar(b, () => set(ref(db, `produtos/${id}/disponivel`), p.disponivel === false), 'Disponibilidade atualizada.')),
      botaoAcao('Editar', () => editarProduto(id)),
      botaoAcao('Excluir', (b) => confirm(`Excluir o produto "${p.nome}"?`)
        && gravar(b, () => remove(ref(db, `produtos/${id}`)), 'Produto excluído.'), 'perigo')));
}

function renderProdutos() {
  const lista = Object.entries(estado.produtos);
  $('lista-produtos').replaceChildren(...(lista.length ? lista.map(linhaProduto) : vazio('Nenhum produto cadastrado.')));
}

function abrirAba(nome) {
  document.querySelector(`.adm-abas [data-aba="${nome}"]`)?.click();
}

function iniciarNovoCombo() {
  const categoriaCombo = categoriasOrdenadas().find(([, categoria]) => categoria.tipo === 'combos');
  if (!categoriaCombo) {return toast('Crie uma categoria do tipo “Combo com sabores” antes de cadastrar combos.', 'erro');}

  abrirAba('produtos');
  limparFormProduto();
  $('prod-categoria').value = categoriaCombo[0];
  ajustarCamposProduto();
  $('form-produto').scrollIntoView({ behavior: 'smooth' });
  $('prod-nome').focus();
}
$('btn-novo-combo')?.addEventListener('click', iniciarNovoCombo);

function editarCombo(id) {
  abrirAba('produtos');
  editarProduto(id);
}

function renderCombos() {
  const container = $('lista-combos');
  if (!container) {return;}

  const combos = Object.entries(estado.produtos)
    .filter(([, produto]) => produto && estado.categorias[produto.categoria]?.tipo === 'combos');

  container.replaceChildren(...(combos.length ? combos.map(([id, combo]) => {
    const temSaboresPermitidos = Array.isArray(combo.saboresPermitidos)
      || (combo.saboresPermitidos && typeof combo.saboresPermitidos === 'object');
    const saboresPermitidos = Array.isArray(combo.saboresPermitidos)
      ? combo.saboresPermitidos
      : (temSaboresPermitidos
        ? Object.values(combo.saboresPermitidos)
        : obterSaboresCadastrados().filter(sabor => sabor.disponivel).map(sabor => sabor.id));
    const quantidadeSabores = parseInt(combo.quantidadeSabores ?? combo.qtdSabores, 10) === 1 ? 1 : 2;
    const resumoSabores = temSaboresPermitidos
      ? `${saboresPermitidos.length} ${saboresPermitidos.length === 1 ? 'sabor permitido' : 'sabores permitidos'}`
      : `Todos os sabores ativos (${saboresPermitidos.length})`;

    return el('article', { className: 'adm-item' },
      el('img', { src: combo.foto || '', alt: '', loading: 'lazy' }),
      el('div', { className: 'adm-item-info' },
        el('strong', { text: combo.nome || 'Combo sem nome' }),
        el('small', { text: `${formatarPreco(combo.precoM)} • Cliente escolhe ${quantidadeSabores} ${quantidadeSabores === 1 ? 'sabor' : 'sabores'}` }),
        el('small', { text: `${resumoSabores}${combo.disponivel === false ? ' • INDISPONÍVEL' : ''}` })),
      el('div', { className: 'adm-acoes' },
        botaoAcao('Editar', () => editarCombo(id))));
  }) : vazio('Nenhum combo cadastrado ainda.')));
}

// ---------- Adicionais ----------

function limparFormAdicional() {
  $('form-adicional').reset();
  $('add-id').value = '';
  $('titulo-adicional').textContent = 'Novo adicional';
  $('btn-cancelar-adicional').hidden = true;
}
$('btn-cancelar-adicional').addEventListener('click', limparFormAdicional);

$('form-adicional').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('add-nome').value.trim();
  const preco = parseFloat($('add-preco').value);
  if (!nome) {return toast('Informe o nome do adicional.', 'erro');}
  if (!(preco >= 0)) {return toast('Informe um preço válido (zero ou maior).', 'erro');}
  const id = $('add-id').value || push(ref(db, 'adicionais')).key;
  if (await gravar(e.submitter, () => set(ref(db, `adicionais/${id}`), { nome, preco }), 'Adicional salvo!')) {limparFormAdicional();}
});

function renderAdicionais() {
  const lista = Object.entries(estado.adicionais);
  $('lista-adicionais').replaceChildren(...(lista.length ? lista.map(([id, a]) => el('article', { className: 'adm-item' },
    el('div', { className: 'adm-item-info' }, el('strong', { text: a.nome }), el('small', { text: formatarPreco(a.preco) })),
    el('div', { className: 'adm-acoes' },
      botaoAcao('Editar', () => {
        $('add-id').value = id; $('add-nome').value = a.nome; $('add-preco').value = a.preco;
        $('titulo-adicional').textContent = 'Editar adicional'; $('btn-cancelar-adicional').hidden = false;
        $('add-nome').focus();
      }),
      botaoAcao('Excluir', (b) => confirm(`Excluir o adicional "${a.nome}"?`)
        && gravar(b, () => remove(ref(db, `adicionais/${id}`)), 'Adicional excluído.'), 'perigo'))))
    : vazio('Nenhum adicional cadastrado.')));
}

// ---------- Categorias ----------

function limparFormCategoria() {
  $('form-categoria').reset();
  $('cat-id').value = '';
  $('titulo-categoria').textContent = 'Nova categoria';
  $('btn-cancelar-categoria').hidden = true;
}
$('btn-cancelar-categoria').addEventListener('click', limparFormCategoria);

$('form-categoria').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('cat-nome').value.trim();
  if (!nome) {return toast('Informe o nome da categoria.', 'erro');}
  const idEdicao = $('cat-id').value;
  const id = idEdicao || push(ref(db, 'categorias')).key;
  const ordem = idEdicao ? (estado.categorias[id]?.ordem ?? 0)
    : Math.max(-1, ...Object.values(estado.categorias).map(c => c.ordem ?? 0)) + 1;
  const dados = { nome, titulo: $('cat-titulo').value.trim(), icone: $('cat-icone').value.trim(), tipo: $('cat-tipo').value, ordem };
  if (await gravar(e.submitter, () => set(ref(db, `categorias/${id}`), dados), 'Categoria salva!')) {limparFormCategoria();}
});

// Reescreve a ordem de todas como 0,1,2... para nunca haver empate.
async function moverCategoria(id, deslocamento, botao) {
  const ids = categoriasOrdenadas().map(([i]) => i);
  const de = ids.indexOf(id), para = de + deslocamento;
  if (para < 0 || para >= ids.length) {return;}
  ids.splice(para, 0, ids.splice(de, 1)[0]);
  const alteracoes = Object.fromEntries(ids.map((i, pos) => [`categorias/${i}/ordem`, pos]));
  await gravar(botao, () => update(ref(db), alteracoes), 'Ordem atualizada.');
}

function excluirCategoria(id, botao) {
  const quantos = Object.values(estado.produtos).filter(p => p.categoria === id).length;
  const aviso = quantos
    ? `A categoria "${estado.categorias[id].nome}" tem ${quantos} produto(s). Eles ficarão ocultos no cardápio. Excluir mesmo assim?`
    : `Excluir a categoria "${estado.categorias[id].nome}"?`;
  if (confirm(aviso)) {gravar(botao, () => remove(ref(db, `categorias/${id}`)), 'Categoria excluída.');}
}

function renderCategorias() {
  const lista = categoriasOrdenadas();
  $('lista-categorias').replaceChildren(...(lista.length ? lista.map(([id, c], _pos) => el('article', { className: 'adm-item' },
    el('div', { className: 'adm-item-info' },
      el('strong', { text: `${c.icone || ''} ${c.nome}` }), el('small', { text: NOMES_TIPO[c.tipo] || c.tipo })),
    el('div', { className: 'adm-acoes' },
      botaoAcao('▲', (b) => moverCategoria(id, -1, b)),
      botaoAcao('▼', (b) => moverCategoria(id, 1, b)),
      botaoAcao('Editar', () => {
        $('cat-id').value = id; $('cat-nome').value = c.nome; $('cat-icone').value = c.icone || '';
        $('cat-titulo').value = c.titulo || ''; $('cat-tipo').value = c.tipo;
        $('titulo-categoria').textContent = 'Editar categoria'; $('btn-cancelar-categoria').hidden = false;
        $('cat-nome').focus();
      }),
      botaoAcao('Excluir', (b) => excluirCategoria(id, b), 'perigo')))) : vazio('Nenhuma categoria criada.')));
}

// ---------- Bairros e taxas ----------

function modoAtualTaxa() {
  return !estado.entrega.cobrarTaxa ? 'sem' : estado.entrega.modo;
}

function renderEntrega() {
  const modo = modoAtualTaxa();
  document.querySelectorAll('input[name="modo-taxa"]').forEach(r => { r.checked = r.value === modo; });
  $('taxa-unica').value = estado.entrega.taxaUnica ?? 0;
  $('pedido-minimo').value = estado.entrega.pedidoMinimo ?? 0;
  $('grupo-taxa-unica').hidden = modo !== 'unica';
}
document.querySelectorAll('input[name="modo-taxa"]').forEach(r =>
  r.addEventListener('change', () => { $('grupo-taxa-unica').hidden = r.value !== 'unica' || !r.checked; }));

$('form-entrega').addEventListener('submit', async (e) => {
  e.preventDefault();
  const escolhido = document.querySelector('input[name="modo-taxa"]:checked')?.value;
  const taxaUnica = parseFloat($('taxa-unica').value) || 0;
  const pedidoMinimo = parseFloat($('pedido-minimo').value) || 0;
  if (!escolhido) {return toast('Escolha como a taxa será cobrada.', 'erro');}
  if (taxaUnica < 0) {return toast('A taxa não pode ser negativa.', 'erro');}
  if (pedidoMinimo < 0) {return toast('O pedido mínimo não pode ser negativo.', 'erro');}
  // "Sem taxa" desliga a cobrança e preserva o modo anterior (as regras exigem o campo).
  const config = {
    cobrarTaxa: escolhido !== 'sem',
    modo: escolhido === 'sem' ? estado.entrega.modo || 'bairro' : escolhido,
    taxaUnica: Number(taxaUnica.toFixed(2)),
    pedidoMinimo: Number(pedidoMinimo.toFixed(2))
  };
  await gravar(e.submitter, () => set(ref(db, 'configuracoes/entrega'), config), 'Taxa de entrega salva!');
});

function limparFormBairro() {
  $('form-bairro').reset();
  $('bairro-id').value = '';
  $('titulo-bairro').textContent = 'Novo bairro';
  $('btn-cancelar-bairro').hidden = true;
}
$('btn-cancelar-bairro').addEventListener('click', limparFormBairro);

$('form-bairro').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('bairro-nome').value.trim();
  const taxa = parseFloat($('bairro-taxa').value);
  if (!nome) {return toast('Informe o nome do bairro.', 'erro');}
  if (!(taxa >= 0)) {return toast('Informe uma taxa válida (zero ou maior).', 'erro');}
  const id = $('bairro-id').value || push(ref(db, 'bairros')).key;
  if (await gravar(e.submitter, () => set(ref(db, `bairros/${id}`), { nome, taxa }), 'Bairro salvo!')) {limparFormBairro();}
});

function renderBairros() {
  const lista = Object.entries(estado.bairros).sort(([, a], [, b]) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('lista-bairros').replaceChildren(...(lista.length ? lista.map(([id, b]) => el('article', { className: 'adm-item' },
    el('div', { className: 'adm-item-info' },
      el('strong', { text: b.nome }), el('small', { text: b.taxa > 0 ? formatarPreco(b.taxa) : 'Entrega grátis' })),
    el('div', { className: 'adm-acoes' },
      botaoAcao('Editar', () => {
        $('bairro-id').value = id; $('bairro-nome').value = b.nome; $('bairro-taxa').value = b.taxa;
        $('titulo-bairro').textContent = 'Editar bairro'; $('btn-cancelar-bairro').hidden = false;
        $('bairro-nome').focus();
      }),
      botaoAcao('Excluir', (btn) => confirm(`Excluir o bairro "${b.nome}"?`)
        && gravar(btn, () => remove(ref(db, `bairros/${id}`)), 'Bairro excluído.'), 'perigo'))))
    : vazio('Nenhum bairro cadastrado.')));
}

// ---------- Configurações ----------

function renderConfig() {
  const r = estado.restaurante;
  // Não sobrescreve o que o dono está digitando no momento.
  if (document.activeElement?.closest('#form-config')) {return;}
  $('cfg-nome').value = r.nome || '';
  $('cfg-whatsapp').value = r.whatsapp || '';
  $('cfg-horario').value = r.horario || '';
  $('cfg-mensagem').value = r.mensagemWhatsapp || '';
}

function atualizarBotoesStatusLoja(aberta) {
  const btnAberta = $('btn-loja-aberta');
  const btnFechada = $('btn-loja-fechada');
  if (!btnAberta || !btnFechada) {return;}

  btnAberta.classList.toggle('ativo', aberta);
  btnFechada.classList.toggle('ativo', !aberta);
}

$('btn-loja-aberta')?.addEventListener('click', (e) =>
  gravar(e.currentTarget, () => set(ref(db, 'configuracoes/statusLoja'), true), 'Loja aberta.'));

$('btn-loja-fechada')?.addEventListener('click', (e) =>
  gravar(e.currentTarget, () => set(ref(db, 'configuracoes/statusLoja'), false), 'Loja fechada.'));

$('form-config').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('cfg-nome').value.trim();
  let whatsapp = somenteDigitos($('cfg-whatsapp').value);
  if (whatsapp.length === 10 || whatsapp.length === 11) {whatsapp = `55${whatsapp}`;} // acrescenta o código do Brasil
  if (!nome) {return toast('Informe o nome do restaurante.', 'erro');}
  if (!/^\d{12,13}$/.test(whatsapp)) {return toast('WhatsApp inválido. Informe o DDD e o número.', 'erro');}
  const dados = { nome, whatsapp, horario: $('cfg-horario').value.trim(), mensagemWhatsapp: $('cfg-mensagem').value.trim() };
  if (await gravar(e.submitter, () => set(ref(db, 'configuracoes/restaurante'), dados), 'Configurações salvas!')) {
    $('cfg-whatsapp').value = whatsapp;
  }
});

// ---------- Impressora ----------

function atualizarStatusImpressora(conectada, nome) {
  $('status-impressora').textContent = conectada ? `Conectada${nome ? ` (${nome})` : ''}` : 'Desconectada';
  $('btn-conectar').hidden = conectada;
  $('btn-desconectar').hidden = !conectada;
}

function renderImpressora() {
  $('largura-papel').value = String(estado.prefs.colunas);
  $('impressao-auto').checked = !!estado.prefs.auto;
  atualizarStatusImpressora(impressora.impressoraConectada());
  if (!impressora.bluetoothDisponivel()) {
    $('aviso-bluetooth').textContent = impressora.MSG_SEM_BLUETOOTH;
    $('aviso-bluetooth').hidden = false;
    $('btn-conectar').disabled = true;
  }
}

impressora.configurarCallbacks({
  aoMudarStatus: atualizarStatusImpressora,
  aoFalhar: (mensagem) => toast(mensagem, 'erro')
});

function salvarPrefs() { gravarLocal(CHAVE_PREFS, estado.prefs); }

$('btn-conectar').addEventListener('click', async (e) => {
  try {
    await comCarregamento(e.currentTarget, () => impressora.conectarImpressora());
    toast('Impressora conectada!');
  } catch (erro) {
    toast(erro.name === 'NotFoundError' ? 'Nenhuma impressora foi selecionada.' : (erro.message || 'Falha ao conectar.'), 'erro');
  }
});
$('btn-desconectar').addEventListener('click', () => { impressora.desconectarImpressora(); toast('Impressora desconectada.'); });
$('largura-papel').addEventListener('change', (e) => { estado.prefs.colunas = Number(e.target.value); salvarPrefs(); });
$('impressao-auto').addEventListener('change', (e) => {
  estado.prefs.auto = e.target.checked;
  salvarPrefs();
  if (e.target.checked && !impressora.impressoraConectada()) {toast('Conecte a impressora para a impressão automática funcionar.', 'erro');}
});
$('btn-teste').addEventListener('click', async (e) => {
  try { await comCarregamento(e.currentTarget, () => impressora.imprimirTeste(opcoesCupom())); toast('Teste enviado!'); }
  catch { toast('Não foi possível imprimir. Conecte a impressora primeiro.', 'erro'); }
});
$('btn-teste-navegador').addEventListener('click', () => impressora.imprimirTestePeloNavegador(opcoesCupom()));
