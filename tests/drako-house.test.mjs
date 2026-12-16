// Suíte de testes automatizados para Drako House (sem dependências externas, Node 18+).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

// ============================================================================
// Mock leve de DOM e HTML (suficiente para executar admin.js e script.js reais)
// ============================================================================

function parsearAtributos(bruto) {
  const attrs = {};
  const regex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = regex.exec(bruto)) !== null) {
    const chave = m[1];
    const valor = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[chave] = valor;
  }
  return attrs;
}

function extrairElementosPorHtml(html) {
  const tokens = [];
  const regexTag = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let ultimo = 0;
  let match;
  while ((match = regexTag.exec(html)) !== null) {
    if (match.index > ultimo) {
      tokens.push({ tipo: 'texto', valor: html.slice(ultimo, match.index) });
    }
    const completo = match[0];
    const tag = match[1].toLowerCase();
    const fechando = completo.startsWith('</');
    const autoFechando = completo.endsWith('/>') || ['input', 'img', 'br', 'hr', 'meta', 'link'].includes(tag);
    tokens.push({ tipo: 'tag', tag, fechando, autoFechando, attrs: fechando ? {} : parsearAtributos(match[2]) });
    ultimo = regexTag.lastIndex;
  }
  if (ultimo < html.length) {
    tokens.push({ tipo: 'texto', valor: html.slice(ultimo) });
  }
  return tokens;
}

function criarAmbienteDom(htmlInicial = '') {
  const ouvintesDocumento = new Map();
  let documento;

  class ListaClasses {
    constructor(el) { this.el = el; }
    _obter() { return String(this.el._attrs.class || '').split(/\s+/).filter(Boolean); }
    _salvar(lista) { this.el._attrs.class = lista.join(' '); }
    add(...nomes) { const s = new Set(this._obter()); nomes.forEach(n => n && s.add(n)); this._salvar([...s]); }
    remove(...nomes) { const s = new Set(this._obter()); nomes.forEach(n => s.delete(n)); this._salvar([...s]); }
    toggle(nome, forcar) {
      const tem = this.contains(nome);
      const ativar = forcar === undefined ? !tem : !!forcar;
      if (ativar) {this.add(nome);} else {this.remove(nome);}
      return ativar;
    }
    contains(nome) { return this._obter().includes(nome); }
  }

  class ElementoMock {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.nodeType = 1;
      this.children = [];
      this.parentNode = null;
      this._attrs = {};
      this.style = { setProperty(k, v) { this[k] = v; } };
      this.dataset = {};
      this._ouvintes = new Map();
      this._textContent = '';
      this._value = '';
      this.checked = false;
      this.disabled = false;
      this.hidden = false;
      this.selectedIndex = 0;
      this.files = [];
      this.classList = new ListaClasses(this);
      this.onchange = null;
      this.onclick = null;
      this.oninput = null;
    }

    get id() { return this._attrs.id || ''; }
    set id(v) { this._attrs.id = String(v); }
    get className() { return this._attrs.class || ''; }
    set className(v) { this._attrs.class = String(v); }
    get type() { return this._attrs.type || (this.tagName === 'SELECT' ? 'select-one' : 'text'); }
    set type(v) { this._attrs.type = String(v); }
    get name() { return this._attrs.name || ''; }
    set name(v) { this._attrs.name = String(v); }
    get href() { return this._attrs.href || ''; }
    set href(v) { this._attrs.href = String(v); }
    get placeholder() { return this._attrs.placeholder || ''; }
    set placeholder(v) { this._attrs.placeholder = String(v); }

    get value() {
      if (this.tagName === 'SELECT') {
        if (this._value) {return this._value;}
        const opt = this.children.find(c => c.tagName === 'OPTION' && c._attrs.selected !== undefined) || this.children[0];
        return opt ? opt.value : '';
      }
      return this._value;
    }
    set value(v) {
      this._value = v === undefined || v === null ? '' : String(v);
      if (this.tagName === 'SELECT') {
        const idx = this.children.findIndex(c => c.tagName === 'OPTION' && c.value === this._value);
        if (idx >= 0) {this.selectedIndex = idx;}
      }
    }

    get textContent() {
      if (this.children.length === 0) {return this._textContent;}
      return this.children.map(c => c.textContent).join('');
    }
    set textContent(v) {
      this.children = [];
      this._textContent = v === undefined || v === null ? '' : String(v);
    }
    get innerText() { return this.textContent; }
    set innerText(v) { this.textContent = v; }

    get innerHTML() { return this.textContent; }
    set innerHTML(html) {
      this.children = [];
      this._textContent = '';
      construirArvoreEm(this, String(html || ''));
    }

    setAttribute(k, v) {
      this._attrs[k] = String(v);
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = String(v);
      }
      if (k === 'hidden') {this.hidden = true;}
      if (k === 'checked') {this.checked = true;}
      if (k === 'disabled') {this.disabled = true;}
      if (k === 'value') {this._value = String(v);}
    }
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; }
    hasAttribute(k) { return k in this._attrs; }

    appendChild(no) {
      if (!no) {return no;}
      no.parentNode = this;
      this.children.push(no);
      return no;
    }
    append(...nos) {
      nos.forEach(n => {
        if (typeof n === 'string') {
          this._textContent += n;
        } else if (n && n.nodeType === 1) {
          this.appendChild(n);
        }
      });
    }
    replaceChildren(...nos) {
      this.children = [];
      this._textContent = '';
      this.append(...nos);
    }
    remove() {
      if (!this.parentNode) {return;}
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }

    addEventListener(tipo, fn) {
      if (!this._ouvintes.has(tipo)) {this._ouvintes.set(tipo, []);}
      this._ouvintes.get(tipo).push(fn);
    }
    async dispatchEvent(evento) {
      evento.target = evento.target || this;
      evento.currentTarget = this;
      if (!evento.preventDefault) {evento.preventDefault = () => {};}
      if (!evento.stopPropagation) {evento.stopPropagation = () => {};}
      const lista = this._ouvintes.get(evento.type) || [];
      for (const fn of lista) {
        await fn.call(this, evento);
      }
      if (evento.type === 'change' && typeof this.onchange === 'function') {await this.onchange(evento);}
      if (evento.type === 'click' && typeof this.onclick === 'function') {await this.onclick(evento);}
      if (evento.type === 'input' && typeof this.oninput === 'function') {await this.oninput(evento);}
      // Simula o bubbling dos eventos DOM usados pela delegação do cliente/admin.
      if (evento.bubbles !== false && this.parentNode) {
        await this.parentNode.dispatchEvent({ ...evento, currentTarget: this.parentNode });
      } else if (evento.bubbles !== false && !this.parentNode) {
        await documento.disparar(evento.type, { ...evento, target: evento.target });
      }
    }
    async click() {
      if (this.tagName === 'INPUT' && this.type === 'checkbox') {
        this.checked = !this.checked;
        await this.dispatchEvent({ type: 'change', target: this });
      }
      await this.dispatchEvent({ type: 'click', target: this });
    }
    focus() { documento.activeElement = this; }
    scrollIntoView() {}
    reset() {
      this.querySelectorAll('input, textarea, select').forEach(campo => {
        if (campo.type === 'checkbox' || campo.type === 'radio') {campo.checked = false;}
        else {campo.value = '';}
      });
    }

    closest(seletor) {
      let atual = this;
      while (atual && atual.nodeType === 1) {
        if (casaSeletorSimples(atual, seletor)) {return atual;}
        atual = atual.parentNode;
      }
      return null;
    }
    querySelector(seletor) { return this.querySelectorAll(seletor)[0] || null; }
    querySelectorAll(seletor) {
      const partes = seletor.trim().split(',').map(s => s.trim()).filter(Boolean);
      const encontrados = new Set();
      for (const parte of partes) {
        const cadeia = parte.split(/\s+/).filter(Boolean);
        coletarPorCadeia(this, cadeia, 0, encontrados);
      }
      return [...encontrados];
    }
  }

  function casaSeletorSimples(el, seletor) {
    let resto = seletor.trim();
    const pseudoChecked = resto.includes(':checked');
    if (pseudoChecked) {resto = resto.replace(':checked', '');}
    if (pseudoChecked && !el.checked) {return false;}

    const attrs = [];
    resto = resto.replace(/\[([^\]=]+)(?:=["']?([^"'\]]*)["']?)?\]/g, (_, k, v) => {
      attrs.push([k.trim(), v]);
      return '';
    });

    const classes = [];
    resto = resto.replace(/\.([a-zA-Z0-9_-]+)/g, (_, c) => {
      classes.push(c);
      return '';
    });

    let idEsperado = null;
    resto = resto.replace(/#([a-zA-Z0-9_-]+)/g, (_, id) => {
      idEsperado = id;
      return '';
    });

    const tagEsperada = resto.trim().toUpperCase();
    if (tagEsperada && el.tagName !== tagEsperada) {return false;}
    if (idEsperado !== null && el.id !== idEsperado) {return false;}
    for (const c of classes) {if (!el.classList.contains(c)) {return false;}}
    for (const [k, v] of attrs) {
      if (v === undefined) {
        if (!el.hasAttribute(k)) {return false;}
      } else if (k === 'type') {
        if (el.type !== v) {return false;}
      } else if (k === 'name') {
        if (el.name !== v) {return false;}
      } else if (el.getAttribute(k) !== v) {
        return false;
      }
    }
    return true;
  }

  function coletarDescendentes(raiz, resultado = []) {
    for (const filho of raiz.children) {
      resultado.push(filho);
      coletarDescendentes(filho, resultado);
    }
    return resultado;
  }

  function coletarPorCadeia(raiz, cadeia, indice, encontrados) {
    if (indice >= cadeia.length) {return;}
    const desc = coletarDescendentes(raiz);
    for (const el of desc) {
      if (casaSeletorSimples(el, cadeia[indice])) {
        if (indice === cadeia.length - 1) {encontrados.add(el);}
        else {coletarPorCadeia(el, cadeia, indice + 1, encontrados);}
      }
    }
  }

  function construirArvoreEm(pai, html) {
    const pilha = [pai];
    const tokens = extrairElementosPorHtml(html);
    for (const tk of tokens) {
      const topo = pilha[pilha.length - 1];
      if (tk.tipo === 'texto') {
        const limpo = tk.valor.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        if (topo.children.length === 0) {topo._textContent += limpo;}
        continue;
      }
      if (tk.fechando) {
        if (pilha.length > 1) {pilha.pop();}
        continue;
      }
      const el = new ElementoMock(tk.tag);
      for (const [k, v] of Object.entries(tk.attrs)) {el.setAttribute(k, v);}
      topo.appendChild(el);
      if (!tk.autoFechando) {pilha.push(el);}
    }
  }

  const raiz = new ElementoMock('html');
  if (htmlInicial) {construirArvoreEm(raiz, htmlInicial);}

  documento = {
    readyState: 'complete',
    activeElement: null,
    documentElement: raiz,
    body: raiz.querySelector('body') || raiz,
    createElement: (tag) => new ElementoMock(tag),
    createTextNode: (text) => {
      const no = new ElementoMock('#text');
      no._textContent = text === undefined || text === null ? '' : String(text);
      no.nodeType = 3;
      return no;
    },
    getElementById: (id) => coletarDescendentes(raiz).find(e => e.id === id) || null,
    querySelector: (sel) => raiz.querySelector(sel),
    querySelectorAll: (sel) => raiz.querySelectorAll(sel),
    addEventListener: (tipo, fn) => {
      if (!ouvintesDocumento.has(tipo)) {ouvintesDocumento.set(tipo, []);}
      ouvintesDocumento.get(tipo).push(fn);
    },
    async disparar(tipo, evento = {}) {
      for (const fn of ouvintesDocumento.get(tipo) || []) {await fn({ type: tipo, ...evento });}
    }
  };

  return documento;
}

// ============================================================================
// Banco em memória simulando Firebase Realtime Database (SDK Modular e Compat)
// ============================================================================

function criarBancoMemoria(dadosIniciais = {}) {
  let dados = JSON.parse(JSON.stringify(dadosIniciais));
  const ouvintes = [];
  let seqPush = 1;

  const dividirCaminho = (c) => String(c || '').split('/').filter(Boolean);

  function lerNo(caminho) {
    const partes = dividirCaminho(caminho);
    let atual = dados;
    for (const p of partes) {
      if (atual === null || atual === undefined || typeof atual !== 'object') {return null;}
      atual = atual[p];
    }
    return atual === undefined ? null : JSON.parse(JSON.stringify(atual));
  }

  function gravarNo(caminho, valor) {
    const partes = dividirCaminho(caminho);
    if (partes.length === 0) {
      dados = valor === null ? {} : JSON.parse(JSON.stringify(valor));
      return;
    }
    let atual = dados;
    for (let i = 0; i < partes.length - 1; i++) {
      const p = partes[i];
      if (!atual[p] || typeof atual[p] !== 'object') {atual[p] = {};}
      atual = atual[p];
    }
    const ultimo = partes[partes.length - 1];
    if (valor === null || valor === undefined) {delete atual[ultimo];}
    else {atual[ultimo] = JSON.parse(JSON.stringify(valor));}
  }

  function notificar(caminhoAlterado) {
    const norm = dividirCaminho(caminhoAlterado).join('/');
    for (const item of ouvintes) {
      const obs = dividirCaminho(item.caminho).join('/');
      if (!obs || !norm || norm === obs || norm.startsWith(obs + '/') || obs.startsWith(norm + '/')) {
        item.cb(criarSnapshot(item.caminho));
      }
    }
  }

  function criarSnapshot(caminho) {
    const val = lerNo(caminho);
    return {
      key: dividirCaminho(caminho).slice(-1)[0] || null,
      val: () => (val === null ? null : JSON.parse(JSON.stringify(val))),
      exists: () => val !== null && val !== undefined,
      forEach: (fn) => {
        if (!val || typeof val !== 'object') {return;}
        for (const [k, v] of Object.entries(val)) {
          fn({ key: k, val: () => JSON.parse(JSON.stringify(v)) });
        }
      }
    };
  }

  function criarRef(caminho) {
    const normalizado = dividirCaminho(caminho).join('/');
    return {
      _caminho: normalizado,
      key: dividirCaminho(normalizado).slice(-1)[0] || null,
      orderByChild() { return this; },
      limitToLast() { return this; },
      push(valor) {
        const chave = `-TestKey${String(seqPush++).padStart(6, '0')}`;
        const filho = criarRef(`${normalizado}/${chave}`);
        if (valor !== undefined) {return filho.set(valor);}
        return filho;
      },
      async once(evento, cb) {
        const snap = criarSnapshot(normalizado);
        if (cb) {cb(snap);}
        return snap;
      },
      on(evento, cb) {
        const registro = { caminho: normalizado, cb };
        ouvintes.push(registro);
        cb(criarSnapshot(normalizado));
        return () => this.off(evento, cb);
      },
      off() {},
      async set(valor) {
        gravarNo(normalizado, valor);
        notificar(normalizado);
      },
      async update(objeto) {
        const temCaminhos = Object.keys(objeto || {}).some(k => k.includes('/'));
        if (temCaminhos || !normalizado) {
          for (const [k, v] of Object.entries(objeto || {})) {
            const alvo = normalizado ? `${normalizado}/${k}` : k;
            gravarNo(alvo, v);
            notificar(alvo);
          }
        } else {
          const atual = lerNo(normalizado) || {};
          for (const [k, v] of Object.entries(objeto || {})) {
            if (v === null || v === undefined) {delete atual[k];}
            else {atual[k] = v;}
          }
          gravarNo(normalizado, atual);
          notificar(normalizado);
        }
      },
      async remove() {
        gravarNo(normalizado, null);
        notificar(normalizado);
      }
    };
  }

  return { lerNo, gravarNo, criarRef, criarSnapshot };
}

function criarStorageMemoria() {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
    clear: () => mapa.clear()
  };
}

// ============================================================================
// 1. TESTES DE ESTRUTURA HTML & REGRAS DO FIREBASE
// ============================================================================

test('HTML: admin.html e index.html possuem todos os IDs obrigatórios das novas funcionalidades', () => {
  const adminHtml = lerArquivo('admin.html');
  const indexHtml = lerArquivo('index.html');

  const idsAdmin = [
    'aba-clientes', 'aba-combos', 'lista-combos', 'btn-novo-combo',
    'form-cliente', 'busca-clientes', 'lista-clientes', 'contador-clientes',
    'btn-novo-cliente', 'cli-telefone-original', 'cli-nome', 'cli-telefone',
    'cli-endereco', 'cli-numero', 'cli-bairro', 'cli-referencia', 'lista-bairros-clientes',
    'prod-sabores', 'grupo-sabores-combo', 'novo-sabor-nome', 'novo-sabor-desc',
    'btn-adicionar-sabor', 'btn-marcar-todos-sabores', 'btn-desmarcar-todos-sabores',
    'lista-sabores-combo'
  ];
  for (const id of idsAdmin) {
    assert.ok(adminHtml.includes(`id="${id}"`), `Falta id="${id}" em admin.html`);
  }

  const idsIndex = [
    'modal-combo-sabores', 'modal-combo-titulo', 'modal-combo-descricao',
    'combo-sabores-opcoes', 'btn-confirmar-combo', 'nome-cliente', 'telefone-cliente',
    'endereco-cliente', 'numero-casa', 'bairro', 'bairro-texto', 'ponto-referencia',
    'endereco-salvo-box', 'campos-endereco-detalhe', 'btn-visualizar-cardapio', 'btn-finalizar', 'lista-itens-carrinho'
  ];
  for (const id of idsIndex) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Falta id="${id}" em index.html`);
  }
});

test('Cliente: viewport permite zoom por gesto', () => {
  const html = lerArquivo('index.html');
  const viewport = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1] || '';
  assert.match(viewport, /width=device-width/);
  assert.doesNotMatch(viewport, /maximum-scale|user-scalable\s*=\s*no/i);
});

test('Regras Firebase: database.rules.json valida sabores, combos, clientes e mantém regras antigas', () => {
  const regras = JSON.parse(lerArquivo('database.rules.json')).rules;

  // Regras antigas preservadas
  for (const no of ['admins', 'produtos', 'adicionais', 'categorias', 'bairros', 'configuracoes', 'pedidos', 'pedidosStatus', 'adminTokens']) {
    assert.ok(regras[no], `Nó "${no}" deve continuar existindo`);
  }

  // Sabores por combo em produtos
  assert.equal(regras.produtos.$produtoId.quantidadeSabores['.validate'], 'newData.val() === 1 || newData.val() === 2');
  assert.ok(regras.produtos.$produtoId.saboresPermitidos.$indice['.validate'].includes('newData.isString()'));

  // Nó sabores
  assert.equal(regras.sabores['.read'], true);
  assert.ok(regras.sabores['.write'].includes("auth.token.admin === true"));
  assert.equal(regras.sabores.$saborId['.validate'], "newData.hasChildren(['nome'])");
  assert.equal(regras.sabores.$saborId.$outro, undefined);

  // Dados de clientes: somente administradores podem ler ou gravar; clientes usam a API autenticada.
  assert.ok(regras.clientes['.read'].includes("auth.token.admin === true"));
  assert.equal(regras.clientes.$telefone['.read'], undefined);
  assert.ok(regras.clientes.$telefone['.write'].includes("root.child('admins').child(auth.uid).val() === true"));
  assert.ok(regras.pedidos.$pedidoId['.write'].includes("!data.exists()"));
  assert.equal(regras.pedidosStatus.$pedidoId.status['.read'], true);
  assert.equal(regras.pedidosStatus.$pedidoId['.read'].includes('=== true'), true);
});

// ============================================================================
// 2. TESTES DE INTEGRAÇÃO DO PAINEL ADMIN (admin.js REAL)
// ============================================================================

async function iniciarAdminTeste(dadosIniciais) {
  const banco = criarBancoMemoria(dadosIniciais);
  const doc = criarAmbienteDom(lerArquivo('admin.html'));
  const storage = criarStorageMemoria();
  const alertas = [];

  globalThis.document = doc;
  globalThis.localStorage = storage;
  globalThis.confirm = () => true;
  globalThis.window = { location: { hash: '' } };

  const utilsFonte = lerArquivo('utils.js');
  const utilsUrl = `data:text/javascript;base64,${Buffer.from(utilsFonte).toString('base64')}`;

  const utilsImagemFonte = lerArquivo('utils-imagem.js');
  const utilsImagemUrl = `data:text/javascript;base64,${Buffer.from(utilsImagemFonte).toString('base64')}`;

  const stubStorage = `
    export const getStorage = () => ({});
    export const ref = (storage, path) => ({ path });
    export const uploadBytes = async (ref, blob) => {};
    export const getDownloadURL = async (ref) => 'https://mock-storage.example.com/test-image.jpg';
  `;

  const stubAuth = `
    let _cb = null;
    export const auth = { 
      currentUser: { 
        uid: 'admin-1', 
        email: 'dono@drako.com',
        getIdTokenResult: async () => ({ claims: { admin: true } })
      } 
    };
    export const db = {};
    export const onAuthStateChanged = (_auth, cb) => { _cb = cb; cb(auth.currentUser); };
    export const signInWithEmailAndPassword = async () => {};
    export const signOut = async () => { if (_cb) _cb(null); };
  `;
  const stubDb = `
    const _b = globalThis.__BANCO_TESTE__;
    export const ref = (_db, caminho = '') => _b.criarRef(caminho);
    export const get = (r) => r.once('value');
    export const set = (r, v) => r.set(v);
    export const update = (r, obj) => r.update(obj);
    export const remove = (r) => r.remove();
    export const push = (r) => r.push();
    export const onValue = (r, cb) => r.on('value', cb);
    export const onChildAdded = () => () => {};
    export const onChildChanged = () => () => {};
    export const onChildRemoved = () => () => {};
    export const query = (r) => r;
    export const orderByChild = () => ({});
    export const limitToLast = () => ({});
  `;
  const stubVazio = `
    export const inicializarAbaAparencia = () => {};
    export const iniciarPush = () => {};
    export const MSG_SEM_BLUETOOTH = '';
    export const bluetoothDisponivel = () => false;
    export const impressoraConectada = () => false;
    export const configurarCallbacks = () => {};
    export const conectarImpressora = async () => {};
    export const desconectarImpressora = () => {};
    export const imprimirPedido = async () => {};
    export const imprimirPeloNavegador = () => {};
    export const imprimirTeste = async () => {};
    export const imprimirTestePeloNavegador = () => {};
  `;

  globalThis.__BANCO_TESTE__ = banco;

  const urlAuth = `data:text/javascript;base64,${Buffer.from(stubAuth).toString('base64')}`;
  const urlDb = `data:text/javascript;base64,${Buffer.from(stubDb).toString('base64')}`;
  const urlVazio = `data:text/javascript;base64,${Buffer.from(stubVazio).toString('base64')}`;

  const adminFonte = lerArquivo('admin.js')
    .replace('./firebase-config.js', urlAuth)
    .replace('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js', urlAuth)
    .replace('https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js', urlDb)
    .replace('./utils.js', utilsUrl)
    .replace('./utils-imagem.js', utilsImagemUrl)
    .replace('https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js', `data:text/javascript;base64,${Buffer.from(stubStorage).toString('base64')}`)
    .replace('./printer.js', urlVazio)
    .replace('./aparencia-admin.js', urlVazio)
    .replace('./push.js', urlVazio);

  const adminUrl = `data:text/javascript;base64,${Buffer.from(adminFonte).toString('base64')}`;
  await import(adminUrl);
  await new Promise(r => setTimeout(r, 20));

  return { banco, doc, alertas };
}

test('Admin: cria novos sabores para combos, valida regras de saboresPermitidos, edita e gerencia clientes', async () => {
  const { banco, doc } = await iniciarAdminTeste({
    admins: { 'admin-1': true },
    categorias: {
      batatas: { nome: 'Batatas', tipo: 'batatas', ordem: 1 },
      combos: { nome: 'Combos', tipo: 'combos', ordem: 2 }
    },
    produtos: {
      'bat-1': { nome: 'Batata Cheddar', categoria: 'batatas', precoM: 25, precoG: 35, disponivel: true, foto: 'data:img' },
      'bat-2': { nome: 'Batata Calabresa', categoria: 'batatas', precoM: 26, precoG: 36, disponivel: true, foto: 'data:img' },
      'combo-antigo': {
        nome: 'Combo Antigo', categoria: 'combos', precoM: 30, foto: 'data:img',
        quantidadeSabores: 1
      }
    },
    sabores: {},
    bairros: {
      centro: { nome: 'Centro', taxa: 0 },
      norte: { nome: 'Zona Norte', taxa: 6 }
    },
    clientes: {
      '74999990001': {
        nome: 'Maria Souza',
        telefone: '74999990001',
        endereco: 'Rua das Flores',
        numero: '45',
        bairro: 'Centro',
        referencia: 'Ao lado do mercado',
        atualizadoEm: 1700000000000
      },
      '74988887777': {
        nome: 'João Lima',
        telefone: '74988887777',
        endereco: 'Av. Brasil',
        numero: '200',
        bairro: 'Zona Norte',
        referencia: 'Portão azul',
        atualizadoEm: 1700000100000
      }
    }
  });

  // 1) Seleciona categoria "combos" e verifica visibilidade da seção de sabores
  const selCat = doc.getElementById('prod-categoria');
  await doc.getElementById('btn-novo-combo').click();
  assert.equal(doc.getElementById('prod-categoria').value, 'combos');
  assert.equal(doc.getElementById('aba-produtos').hidden, false);

  selCat.value = 'combos';
  await selCat.dispatchEvent({ type: 'change' });
  assert.equal(doc.getElementById('grupo-sabores').hidden, false);
  assert.equal(doc.getElementById('grupo-sabores-combo').hidden, false);

  // 2) Adiciona um novo sabor exclusivo para combo
  doc.getElementById('novo-sabor-nome').value = 'Frango com Catupiry';
  doc.getElementById('novo-sabor-desc').value = 'Frango desfiado cremoso';
  await doc.getElementById('btn-adicionar-sabor').click();

  const saboresSalvosNoBanco = banco.lerNo('sabores');
  const idsSabores = Object.keys(saboresSalvosNoBanco);
  assert.equal(idsSabores.length, 1);
  const idNovoSabor = idsSabores[0];
  assert.equal(saboresSalvosNoBanco[idNovoSabor].nome, 'Frango com Catupiry');
  assert.equal(saboresSalvosNoBanco[idNovoSabor].disponivel, true);

  // O novo sabor já vem marcado na lista de checkboxes
  const cbsAposAdicionar = doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]');
  const cbNovo = cbsAposAdicionar.find(cb => cb.value === idNovoSabor);
  assert.ok(cbNovo && cbNovo.checked, 'Novo sabor adicionado deve vir marcado');

  const cardComboAntigo = doc.querySelectorAll('#lista-combos .adm-item')
    .find(card => card.textContent.includes('Combo Antigo'));
  assert.match(cardComboAntigo.textContent, /Todos os sabores ativos \(3\)/);
  await doc.querySelector('.adm-abas [data-aba="combos"]').click();
  await cardComboAntigo.querySelectorAll('button').find(btn => btn.textContent === 'Editar').click();
  assert.equal(doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]:checked').length, 3);

  // Impede adicionar sabor duplicado (case-insensitive) ou vazio
  doc.getElementById('novo-sabor-nome').value = 'frango com catupiry';
  await doc.getElementById('btn-adicionar-sabor').click();
  assert.match(doc.getElementById('toast-aviso').textContent, /já existe um sabor/i);
  assert.equal(Object.keys(banco.lerNo('sabores')).length, 1);

  // Adiciona segundo sabor exclusivo e testa Pausar/Ativar
  doc.getElementById('novo-sabor-nome').value = 'Carne Seca';
  await doc.getElementById('btn-adicionar-sabor').click();
  const idSegundoSabor = Object.keys(banco.lerNo('sabores')).find(k => k !== idNovoSabor);
  const itemSegundo = doc.querySelectorAll('#lista-sabores-combo .adm-sabor-item').find(el => el.textContent.includes('Carne Seca'));
  const btnPausarSegundo = itemSegundo.querySelectorAll('button').find(b => b.textContent === 'Pausar');
  await btnPausarSegundo.click();
  assert.equal(banco.lerNo(`sabores/${idSegundoSabor}/disponivel`), false);
  const itemSegundoAtualizado = doc.querySelectorAll('#lista-sabores-combo .adm-sabor-item').find(el => el.textContent.includes('Carne Seca'));
  const btnExcluirSegundo = itemSegundoAtualizado.querySelectorAll('button').find(b => b.textContent === '✕');
  await btnExcluirSegundo.click();
  assert.equal(banco.lerNo(`sabores/${idSegundoSabor}`), null);

  // 3) Testa Marcar todos e Desmarcar todos
  await doc.getElementById('btn-desmarcar-todos-sabores').click();
  assert.equal(doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]:checked').length, 0);

  await doc.getElementById('btn-marcar-todos-sabores').click();
  assert.equal(doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]:checked').length, 3);

  // 4) Validação: tentar salvar sem nenhum sabor marcado
  await doc.getElementById('btn-desmarcar-todos-sabores').click();
  doc.getElementById('prod-nome').value = 'Combo Monstro';
  doc.getElementById('prod-preco-m').value = '49.90';
  doc.getElementById('prod-sabores').value = '2';
  // Simula foto já selecionada carregando produto existente ou disparando erro sem foto primeiro;
  // Para simular foto sem FileReader, editamos um combo com foto ou usamos um produto temporário:
  await banco.criarRef('produtos/combo-tmp').set({
    nome: 'Combo Base', categoria: 'combos', precoM: 40, precoG: 40,
    foto: 'data:image/jpeg;base64,abc', quantidadeSabores: 2, saboresPermitidos: ['bat-1', idNovoSabor]
  });
  await doc.querySelector('.adm-abas [data-aba="combos"]').click();
  assert.equal(doc.getElementById('aba-combos').hidden, false);
  const cardComboBase = doc.querySelectorAll('#lista-combos .adm-item').find(c => c.textContent.includes('Combo Base'));
  const btnEditarCombo = cardComboBase.querySelectorAll('button').find(b => b.textContent === 'Editar');
  assert.ok(btnEditarCombo);
  await btnEditarCombo.click();
  assert.equal(doc.getElementById('aba-produtos').hidden, false);
  assert.equal(doc.getElementById('prod-id').value, 'combo-tmp');

  // Confirma que ao editar, apenas bat-1 e idNovoSabor vieram marcados
  const marcadosEdicao = doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]:checked').map(c => c.value);
  assert.deepEqual(marcadosEdicao.sort(), ['bat-1', idNovoSabor].sort());

  // Tenta salvar com 0 sabores -> deve bloquear e exibir toast de erro
  await doc.getElementById('btn-desmarcar-todos-sabores').click();
  await doc.getElementById('form-produto').dispatchEvent({ type: 'submit', submitter: doc.createElement('button') });
  assert.match(doc.getElementById('toast-aviso').textContent, /pelo menos 1 sabor/i);
  assert.equal(banco.lerNo('produtos/combo-tmp/saboresPermitidos').length, 2);

  // Tenta salvar com quantidade=2 e apenas 1 sabor marcado -> deve bloquear
  doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]')[0].checked = true;
  doc.getElementById('prod-sabores').value = '2';
  await doc.getElementById('form-produto').dispatchEvent({ type: 'submit', submitter: doc.createElement('button') });
  assert.match(doc.getElementById('toast-aviso').textContent, /pelo menos 2 sabores/i);

  // Salva com 2 sabores válidos (bat-1 e idNovoSabor)
  await doc.getElementById('btn-desmarcar-todos-sabores').click();
  doc.querySelectorAll('#lista-sabores-combo input[type="checkbox"]').forEach(cb => {
    if (cb.value === 'bat-1' || cb.value === idNovoSabor) {cb.checked = true;}
  });
  doc.getElementById('prod-nome').value = 'Combo Monstro';
  await doc.getElementById('form-produto').dispatchEvent({ type: 'submit', submitter: doc.createElement('button') });

  const comboSalvo = banco.lerNo('produtos/combo-tmp');
  assert.equal(comboSalvo.nome, 'Combo Monstro');
  assert.equal(comboSalvo.quantidadeSabores, 2);
  assert.deepEqual(comboSalvo.saboresPermitidos.sort(), ['bat-1', idNovoSabor].sort());

  // 5) Aba Clientes: listagem, busca por nome e telefone, edição e exclusão
  assert.equal(doc.querySelectorAll('#lista-clientes .adm-cliente-card').length, 2);

  // Busca por nome
  doc.getElementById('busca-clientes').value = 'Maria';
  await doc.getElementById('busca-clientes').dispatchEvent({ type: 'input' });
  assert.equal(doc.querySelectorAll('#lista-clientes .adm-cliente-card').length, 1);
  assert.match(doc.querySelector('#lista-clientes .adm-cliente-card').textContent, /Maria Souza/);

  // Busca por telefone
  doc.getElementById('busca-clientes').value = '98888';
  await doc.getElementById('busca-clientes').dispatchEvent({ type: 'input' });
  assert.equal(doc.querySelectorAll('#lista-clientes .adm-cliente-card').length, 1);
  assert.match(doc.querySelector('#lista-clientes .adm-cliente-card').textContent, /João Lima/);

  // Limpa busca, edita Maria e altera telefone
  doc.getElementById('busca-clientes').value = '';
  await doc.getElementById('busca-clientes').dispatchEvent({ type: 'input' });
  const cardMaria = doc.querySelectorAll('#lista-clientes .adm-cliente-card').find(c => c.textContent.includes('Maria Souza'));
  const btnEditarMaria = cardMaria.querySelectorAll('button').find(b => b.textContent === 'Editar');
  await btnEditarMaria.click();

  doc.getElementById('cli-nome').value = 'Maria Oliveira';
  doc.getElementById('cli-telefone').value = '(74) 9 9999-0099';
  doc.getElementById('cli-referencia').value = 'Em frente à praça';
  await doc.getElementById('form-cliente').dispatchEvent({ type: 'submit', submitter: doc.createElement('button') });

  assert.equal(banco.lerNo('clientes/74999990001'), null);
  assert.equal(banco.lerNo('clientes/74999990099/nome'), 'Maria Oliveira');
  assert.equal(banco.lerNo('clientes/74999990099/referencia'), 'Em frente à praça');

  // Exclui João Lima
  const cardJoao = doc.querySelectorAll('#lista-clientes .adm-cliente-card').find(c => c.textContent.includes('João Lima'));
  const btnExcluirJoao = cardJoao.querySelectorAll('button').find(b => b.textContent === 'Excluir');
  await btnExcluirJoao.click();
  assert.equal(banco.lerNo('clientes/74988887777'), null);
});

// ============================================================================
// 3. TESTES DE INTEGRAÇÃO DO SITE DO CLIENTE (script.js REAL)
// ============================================================================

async function iniciarClienteTeste(banco, storage = criarStorageMemoria(), firebaseInicializadoDepois = false, telefoneAutenticado = '') {
  const doc = criarAmbienteDom(lerArquivo('index.html'));
  const alertas = [];
  const urlsAbertas = [];
  const ouvintesJanela = new Map();
  const usuarioTelefone = telefoneAutenticado
    ? { phoneNumber: telefoneAutenticado, getIdToken: async () => 'token-de-teste' }
    : null;
  const authTeste = () => ({
    currentUser: usuarioTelefone,
    onAuthStateChanged(callback) { callback(null); },
    signInWithEmailAndPassword: async () => {},
    signOut: async () => {}
  });

  const contexto = {
    window: null,
    document: doc,
    localStorage: storage,
    navigator: { onLine: true },
    console,
    Date, Math, JSON, Object, Array, Set, Map, Number, String, Boolean, RegExp, Promise, parseFloat, parseInt, isNaN, encodeURIComponent,
    setTimeout, clearTimeout,
    alert: (msg) => alertas.push(String(msg)),
    fetch: async (url, opcoes = {}) => {
      if (url !== '/api/cliente') {return { ok: true, json: async () => ({}) };}
      const { acao, cliente } = JSON.parse(opcoes.body || '{}');
      const digitos = String(usuarioTelefone?.phoneNumber || '').replace(/\D/g, '');
      const telefone = digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13) ? digitos.slice(2) : digitos;
      const referencia = banco.criarRef(`clientes/${telefone}`);
      if (acao === 'consultar') {
        const snapshot = await referencia.once('value');
        return { ok: true, json: async () => ({ cliente: snapshot.val() }) };
      }
      if (acao === 'salvar') {
        const snapshot = await referencia.once('value');
        const dados = { ...(snapshot.val() || {}), ...cliente, telefone, atualizadoEm: Date.now() };
        await referencia.set(dados);
        return { ok: true, json: async () => ({ cliente: dados }) };
      }
      return { ok: false, status: 400, json: async () => ({ erro: 'Ação inválida.' }) };
    },
    firebase: {
      apps: firebaseInicializadoDepois ? [] : [{}],
      database: () => ({
        ref: (caminho) => banco.criarRef(caminho)
      }),
      auth: authTeste
    }
  };
  contexto.window = contexto;
  contexto.addEventListener = (tipo, callback) => {
    if (!ouvintesJanela.has(tipo)) {ouvintesJanela.set(tipo, []);}
    ouvintesJanela.get(tipo).push(callback);
  };
  contexto.dispararEventoJanela = async (tipo) => {
    for (const callback of ouvintesJanela.get(tipo) || []) {
      await callback({ type: tipo });
    }
  };
  contexto.open = (url) => { urlsAbertas.push(url); };

  const scriptFonte = lerArquivo('script.js');
  vm.runInNewContext(scriptFonte, contexto, { filename: 'script.js' });
  if (firebaseInicializadoDepois) {contexto.firebase.apps.push({});}
  await doc.disparar('DOMContentLoaded');
  await new Promise(r => setTimeout(r, 20));

  return { contexto, doc, storage, alertas, urlsAbertas };
}

test('Cliente: acompanha abertura e fechamento da loja após inicialização do Firebase', async () => {
  const banco = criarBancoMemoria({ configuracoes: { statusLoja: false } });
  const { contexto, doc } = await iniciarClienteTeste(banco, criarStorageMemoria(), true);
  const overlay = doc.getElementById('overlay-fechado');
  const botaoFinalizar = doc.getElementById('btn-finalizar');

  assert.equal(contexto.lojaAbertaParaPedidos, false);
  assert.equal(overlay.style.display, 'flex');
  assert.equal(botaoFinalizar.disabled, true);
  assert.equal(doc.getElementById('texto-status-loja').innerText, 'Loja fechada no momento');

  await doc.getElementById('btn-visualizar-cardapio').click();
  assert.equal(overlay.style.display, 'none');
  assert.equal(contexto.lojaAbertaParaPedidos, false);

  await banco.criarRef('configuracoes/statusLoja').set(true);
  assert.equal(contexto.lojaAbertaParaPedidos, true);
  assert.equal(overlay.style.display, 'none');
  assert.equal(botaoFinalizar.disabled, false);

  await banco.criarRef('configuracoes/statusLoja').set(false);
  assert.equal(contexto.lojaAbertaParaPedidos, false);
  assert.equal(overlay.style.display, 'flex');
  assert.equal(botaoFinalizar.disabled, true);
});

test('Cliente: status ausente bloqueia pedidos e não usa fallback de loja aberta', async () => {
  const html = lerArquivo('index.html');
  assert.match(html, /id="texto-status-loja" aria-live="polite">Carregando status\.\.\./);
  assert.match(html, /id="btn-finalizar"[^>]*disabled aria-disabled="true"/);

  const { contexto, doc, alertas, urlsAbertas } = await iniciarClienteTeste(
    criarBancoMemoria(),
    criarStorageMemoria(),
    true
  );

  assert.equal(contexto.lojaAbertaParaPedidos, null);
  assert.equal(doc.getElementById('texto-status-loja').innerText, 'Status da loja indisponível');
  assert.equal(doc.getElementById('overlay-fechado').style.display, 'flex');
  assert.equal(doc.getElementById('btn-finalizar').disabled, true);

  contexto.enviarPedido();
  assert.equal(alertas.at(-1), 'Não foi possível confirmar se a loja está aberta. Tente novamente mais tarde.');
  assert.equal(urlsAbertas.length, 0);
});

test('Cliente: oculta categorias sem produtos ativos da página e da navegação', async () => {
  const banco = criarBancoMemoria({
    categorias: {
      disponivel: { nome: 'Disponíveis', tipo: 'simples', ordem: 1 },
      vazia: { nome: 'Sem produtos', tipo: 'simples', ordem: 2 },
      pausada: { nome: 'Pausados', tipo: 'simples', ordem: 3 }
    },
    produtos: {
      ativo: { nome: 'Produto ativo', categoria: 'disponivel', precoM: 12, disponivel: true },
      indisponivel: { nome: 'Produto pausado', categoria: 'pausada', precoM: 10, disponivel: false }
    }
  });
  const { doc } = await iniciarClienteTeste(banco);
  const links = doc.querySelectorAll('#nav-categorias a[data-categoria-dinamica]');
  const linkDisponivel = links.find(link => link.getAttribute('data-categoria-dinamica') === 'disponivel');
  const linkVazio = links.find(link => link.getAttribute('data-categoria-dinamica') === 'vazia');
  const linkPausado = links.find(link => link.getAttribute('data-categoria-dinamica') === 'pausada');

  assert.equal(doc.getElementById('disponivel').style.display, 'block');
  assert.equal(linkDisponivel.style.display, 'inline-flex');
  assert.equal(doc.getElementById('vazia').style.display, 'none');
  assert.equal(linkVazio.style.display, 'none');
  assert.equal(doc.getElementById('pausada').style.display, 'none');
  assert.equal(linkPausado.style.display, 'none');
  assert.equal(doc.getElementById('cardapio-sem-produtos').hidden, true);
});

test('Cliente: mostra e remove o aviso de conexão ao receber eventos do navegador', async () => {
  const { contexto, doc } = await iniciarClienteTeste(
    criarBancoMemoria({ configuracoes: { statusLoja: true } })
  );
  const aviso = doc.getElementById('aviso-sem-conexao');

  assert.equal(aviso.hidden, true);
  contexto.navigator.onLine = false;
  await contexto.dispararEventoJanela('offline');
  assert.equal(aviso.hidden, false);
  assert.match(aviso.textContent, /Sem conexão com a internet/);

  contexto.navigator.onLine = true;
  await contexto.dispararEventoJanela('online');
  assert.equal(aviso.hidden, true);
});

test('Cliente: exibe somente sabores permitidos do combo, respeita quantidade, compatibiliza combos antigos e integra com WhatsApp e clientes', async () => {
  const banco = criarBancoMemoria({
    configuracoes: {
      statusLoja: true,
      entrega: { cobrarTaxa: true, modo: 'bairro', taxaUnica: 0 },
      restaurante: { nome: 'DRAKO HOUSE', whatsapp: '5574999990000', mensagemWhatsapp: 'Obrigado!' }
    },
    categorias: {
      batatas: { nome: 'Batatas', tipo: 'batatas', ordem: 1 },
      combos: { nome: 'Combos', tipo: 'combos', ordem: 2 }
    },
    bairros: {
      centro: { nome: 'Centro', taxa: 4.5 },
      jardim: { nome: 'Jardim', taxa: 0 }
    },
    sabores: {
      'sab-1': { nome: 'Frango Especial', descricao: 'Com catupiry', disponivel: true },
      'sab-pausado': { nome: 'Sabor Pausado', descricao: '', disponivel: false }
    },
    produtos: {
      'bat-1': { nome: 'Batata Bacon', categoria: 'batatas', precoM: 25, precoG: 35, disponivel: true },
      'bat-2': { nome: 'Batata Strogonoff', categoria: 'batatas', precoM: 28, precoG: 38, disponivel: true },
      'combo-monstro': {
        nome: 'Combo Monstro',
        categoria: 'combos',
        precoM: 55,
        disponivel: true,
        quantidadeSabores: 2,
        saboresPermitidos: ['sab-1', 'bat-1', 'sab-pausado', 'sabor-removido']
      },
      'combo-antigo': {
        nome: 'Combo Antigo',
        categoria: 'combos',
        precoM: 45,
        disponivel: true,
        qtdSabores: 1
      }
    },
    clientes: {
      '74999887766': {
        nome: 'Carlos Pereira',
        telefone: '74999887766',
        endereco: 'Rua Nova',
        numero: '101',
        bairro: 'Centro',
        referencia: 'Perto da escola',
        atualizadoEm: 1700000000000
      }
    }
  });

  const { contexto, doc, storage, alertas, urlsAbertas } = await iniciarClienteTeste(
    banco,
    criarStorageMemoria(),
    false,
    '+5574999887766'
  );

  // 1) Combo novo mostra apenas sabores permitidos ativos (sab-1 e bat-1; exclui bat-2, sab-pausado e sabor-removido)
  contexto.abrirModalSabores('combo-monstro');
  const opcoesCombo = doc.querySelectorAll('#combo-sabores-opcoes input[type="checkbox"]').map(c => c.value);
  assert.deepEqual(opcoesCombo.sort(), ['Batata Bacon', 'Frango Especial']);

  // Tentar finalizar com 1 sabor (menos que 2) -> bloqueia
  const checkboxes = doc.querySelectorAll('#combo-sabores-opcoes input[type="checkbox"]');
  checkboxes[0].checked = true;
  await checkboxes[0].dispatchEvent({ type: 'change' });
  await doc.getElementById('btn-confirmar-combo').click();
  assert.match(alertas.at(-1), /exatamente 2 sabores/i);

  // Seleciona o 2º sabor e confirma -> entra no carrinho
  checkboxes[1].checked = true;
  await checkboxes[1].dispatchEvent({ type: 'change' });
  await doc.getElementById('btn-confirmar-combo').click();

  const textoCarrinho = doc.getElementById('lista-itens-carrinho').textContent;
  assert.match(textoCarrinho, /Combo Monstro \(.*Batata Bacon.*\+.*Frango Especial|Combo Monstro \(.*Frango Especial.*\+.*Batata Bacon/);

  // 2) Combo antigo sem saboresPermitidos continua mostrando todos os sabores ativos
  contexto.abrirModalSabores('combo-antigo');
  const opcoesAntigo = doc.querySelectorAll('#combo-sabores-opcoes input[type="checkbox"]').map(c => c.value);
  assert.deepEqual(opcoesAntigo.sort(), ['Batata Bacon', 'Batata Strogonoff', 'Frango Especial']);

  // Tenta marcar 2 em combo de 1 sabor -> bloqueia o 2º
  const cbsAntigo = doc.querySelectorAll('#combo-sabores-opcoes input[type="checkbox"]');
  cbsAntigo[0].checked = true;
  await cbsAntigo[0].dispatchEvent({ type: 'change' });
  cbsAntigo[1].checked = true;
  await cbsAntigo[1].dispatchEvent({ type: 'change' });
  assert.equal(cbsAntigo[1].checked, false);
  assert.match(alertas.at(-1), /só pode escolher 1 sabor/i);
  contexto.fecharModalSabores();

  // 3) Digitar telefone cadastrado preenche nome, endereço, bairro e referência automaticamente
  contexto.abrirModalCarrinho();
  const campoTel = doc.getElementById('telefone-cliente');
  campoTel.value = '(74) 9 9988-7766';
  await doc.querySelector('[data-acao="solicitar-codigo-telefone"]').click();

  assert.equal(doc.getElementById('nome-cliente').value, 'Carlos Pereira');
  assert.equal(doc.getElementById('endereco-cliente').value, 'Rua Nova');
  assert.equal(doc.getElementById('numero-casa').value, '101');
  assert.equal(doc.getElementById('bairro').value, 'centro');
  assert.equal(doc.getElementById('ponto-referencia').value, 'Perto da escola');

  // Cliente altera ponto de referência antes de enviar
  doc.getElementById('ponto-referencia').value = 'Portão branco';
  contexto.enviarPedido();
  await new Promise(r => setTimeout(r, 20));

  // Verifica mensagem do WhatsApp com combo + sabores e endereço atualizado
  assert.equal(urlsAbertas.length, 1);
  const msgWhats = decodeURIComponent(urlsAbertas[0].split('text=')[1]);
  assert.match(msgWhats, /Combo Monstro \(/);
  assert.match(msgWhats, /Portão branco/);

  // Verifica atualização automática no Firebase e no localStorage
  assert.equal(banco.lerNo('clientes/74999887766/referencia'), 'Portão branco');
  const localSalvo = JSON.parse(storage.getItem('drako_cliente_v1'));
  assert.equal(localSalvo.referencia, 'Portão branco');

  // Verifica que o pedido salvo e o resumo público contêm os sabores do combo
  const pedidosSalvos = Object.values(banco.lerNo('pedidos') || {});
  assert.equal(pedidosSalvos.length, 1);
  assert.match(pedidosSalvos[0].itens[0].nome, /Combo Monstro \(/);
  const statusSalvos = Object.values(banco.lerNo('pedidosStatus') || {});
  assert.match(statusSalvos[0].itensResumo, /Combo Monstro \(/);

  // 4) Nova visita com o mesmo localStorage já vem preenchida ao abrir a sacola
  const visita2 = await iniciarClienteTeste(banco, storage);
  visita2.contexto.alterarQtdRapida('bat-1', 1, 'Batata Bacon', 25);
  visita2.contexto.abrirModalCarrinho();
  assert.equal(visita2.doc.getElementById('nome-cliente').value, 'Carlos Pereira');
  assert.equal(visita2.doc.getElementById('endereco-cliente').value, 'Rua Nova');
  assert.equal(visita2.doc.getElementById('ponto-referencia').value, 'Portão branco');
  assert.equal(visita2.doc.getElementById('endereco-salvo-box').style.display, 'flex');

  // 5) Retirada em aparelho novo não apaga endereço salvo anteriormente no Firebase
  const visitaRetirada = await iniciarClienteTeste(banco, criarStorageMemoria(), false, '+5574999887766');
  visitaRetirada.contexto.alterarQtdRapida('bat-1', 1, 'Batata Bacon', 25);
  visitaRetirada.contexto.abrirModalCarrinho();
  visitaRetirada.contexto.selecionarTipoEntrega('retirada');
  visitaRetirada.doc.getElementById('nome-cliente').value = 'Carlos Pereira';
  visitaRetirada.doc.getElementById('telefone-cliente').value = '(74) 9 9988-7766';
  visitaRetirada.contexto.enviarPedido();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(banco.lerNo('clientes/74999887766/endereco'), 'Rua Nova');
  assert.equal(banco.lerNo('clientes/74999887766/referencia'), 'Portão branco');
});
