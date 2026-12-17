/* VendAI — painel do lojista (PWA, JavaScript puro). */
'use strict';

// ============================================================ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const n3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const lerNum = (v) => {
  let t = String(v ?? '').replace(/\s|R\$/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return t && Number.isFinite(n) ? n : NaN;
};
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dataHora = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

// ---- logos (versão para fundo claro e para fundo escuro) e tema
const logoVendai = (cls = 'logo-vendai', estilo = '') =>
  `<img src="/img/vendai-logo.png" alt="VendAI" class="${cls} so-claro" style="${estilo}"><img src="/img/vendai-logo-escuro.png" alt="VendAI" class="${cls} so-escuro" style="${estilo}">`;
// logo da TAK Dev sempre leva ao site da marca (abre em outra aba para não fechar o sistema)
const logoTak = (cls = 'logo-takdev', estilo = '') =>
  `<a href="https://takdev.com.br" target="_blank" rel="noopener" class="link-takdev" title="Conheça a TAK Dev"><img src="/img/takdev-logo.png" alt="TAK Dev" class="${cls} so-claro" style="${estilo}"><img src="/img/takdev-logo-escuro.png" alt="TAK Dev" class="${cls} so-escuro" style="${estilo}"></a>`;
// tema único do painel ("ardósia"): definido no index.html, sem botão de troca

let UNIDADES = {
  un: { nome: 'Unidade', fracionada: false }, kg: { nome: 'Quilo', fracionada: true }, g: { nome: 'Grama', fracionada: true },
  l: { nome: 'Litro', fracionada: true }, ml: { nome: 'Mililitro', fracionada: true }, m: { nome: 'Metro', fracionada: true },
  m2: { nome: 'Metro quadrado', fracionada: true }, m3: { nome: 'Metro cúbico', fracionada: true }, cx: { nome: 'Caixa', fracionada: false },
  fd: { nome: 'Fardo', fracionada: false }, sc: { nome: 'Saco', fracionada: false }, pc: { nome: 'Peça', fracionada: false },
  par: { nome: 'Par', fracionada: false }, dz: { nome: 'Dúzia', fracionada: false }, mil: { nome: 'Milheiro', fracionada: true },
  porcao: { nome: 'Porção', fracionada: false },
};
const SIGLA = { un: 'un', kg: 'kg', g: 'g', l: 'L', ml: 'ml', m: 'm', m2: 'm²', m3: 'm³', cx: 'cx', fd: 'fardo', sc: 'saco', pc: 'pç', par: 'par', dz: 'dz', mil: 'milheiro', porcao: 'porção' };
const fracionada = (u) => !!UNIDADES[u]?.fracionada;
const fmtQtd = (q, u) => `${Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${SIGLA[u] || u}`;

const ORIGENS = { balcao: 'Balcão', online: 'Online', mesa: 'Mesa/comanda' };
const origemRotulo = (o) => (o === 'online' ? `${ic('smartphone', 'ic-p')} Online` : o === 'mesa' ? `${ic('utensils', 'ic-p')} Mesa` : `${ic('store', 'ic-p')} Balcão`);
const setoresLoja = () => (S.loja?.setores?.length ? S.loja.setores : [{ id: 'cozinha', nome: 'Cozinha' }, { id: 'bar', nome: 'Bar' }]);
const nomeSetor = (id) => setoresLoja().find((x) => x.id === id)?.nome || id;
// imprime na térmica do caixa pelo servidor; sem impressora configurada, usa a impressão do navegador
async function imprimirNoCaixa(vendaId, tipo, alternativa) {
  if (vendaId && S.online) {
    try {
      const r = await api(`impressao/venda/${vendaId}`, { metodo: 'POST', corpo: { tipo } });
      if (r.ok) { toast(tipo === 'conta' ? 'Pré-conta enviada para a impressora.' : 'Cupom enviado para a impressora.', 'ok'); return; }
    } catch (e) { if (e.status === 403) { toast(e.message, 'erro'); return; } }
  }
  alternativa();
}
const PAPEL_NOME = { dono: 'Dono', gerente: 'Gerente', caixa: 'Caixa', garcom: 'Garçom' };
const FORMAS = {
  dinheiro: { n: 'Dinheiro', ic: 'banknote' }, pix: { n: 'Pix', ic: 'qr-code' }, debito: { n: 'Débito', ic: 'credit-card' },
  credito: { n: 'Crédito', ic: 'credit-card' }, outro: { n: 'Outro', ic: 'receipt' },
};
const STATUS = {
  novo: ['Novo', 'laranja'], aceito: ['Em preparo', 'amarelo'], pronto: ['Pronto / saiu', 'verde'],
  concluida: ['Concluído', 'verde'], cancelada: ['Cancelado', 'vermelho'],
};

function toast(msg, tipo = '') {
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  el.innerHTML = `${ic(tipo === 'erro' ? 'circle-alert' : tipo === 'ok' ? 'circle-check' : 'sparkles')}<span></span>`;
  el.lastChild.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 5000 : 3000);
}

const guardar = (k, v) => { if (v === null && k.startsWith('vendai_pin_')) return; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço */ } };
const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch { return padrao; } };

// ============================================================ estado
const S = {
  usuario: null, loja: null, ia: false, fotos: false, bloqueada: false,
  produtos: [], categorias: [], carrinho: [], desconto: 0, filtroCat: null, busca: '',
  caixa: undefined, pedidosNovos: 0, ultimoPedidoVisto: 0, iaHistorico: [],
  online: navigator.onLine, ultimaAtividade: Date.now(), inatividadeMin: 15,
};
const gestao = () => ['dono', 'gerente'].includes(S.usuario?.papel);
const dono = () => S.usuario?.papel === 'dono';
const chaveFila = () => `vendai_fila_${S.loja?.slug}`;
const filaOffline = () => ler(chaveFila(), []);

// ============================================================ API
async function api(caminho, { metodo = 'GET', corpo, bruto, tipo } = {}) {
  const op = { method: metodo, headers: {}, credentials: 'same-origin' };
  if (corpo !== undefined) {
    if (bruto) { op.body = corpo; op.headers['content-type'] = tipo; }
    else { op.body = JSON.stringify(corpo); op.headers['content-type'] = 'application/json'; }
  }
  let r;
  try { r = await fetch('/api/' + caminho, op); } catch {
    const e = new Error('Sem conexão com a internet.'); e.offline = true; throw e;
  }
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && !['login', 'cadastro', 'sessao'].includes(caminho)) {
    S.usuario = null; mostrarEntrada(dados.erro);
  }
  if (r.status === 423) mostrarBloqueio();
  if (!r.ok) {
    const e = new Error(dados.erro || `Erro ${r.status}`);
    e.status = r.status; e.dados = dados;
    throw e;
  }
  return dados;
}

// ============================================================ modal
function modal({ titulo, corpo, botoes = [], largo = false, aoAbrir }) {
  fecharModal();
  const fundo = document.createElement('div');
  fundo.className = 'fundo-modal';
  fundo.id = 'modal';
  fundo.innerHTML = `<div class="modal ${largo ? 'largo' : ''}" role="dialog" aria-modal="true">
    <header><h3>${esc(titulo)}</h3><button class="bt fantasma mini icone" data-fechar aria-label="Fechar">${ic('x')}</button></header>
    <div class="corpo">${corpo}</div>
    ${botoes.length ? `<footer>${botoes.map((b, i) => `<button class="bt ${b.classe || ''}" data-b="${i}">${b.texto}</button>`).join('')}</footer>` : ''}
  </div>`;
  document.body.appendChild(fundo);
  fundo.addEventListener('click', (e) => { if (e.target === fundo || e.target.closest('[data-fechar]')) fecharModal(); });
  botoes.forEach((b, i) => {
    const el = $(`[data-b="${i}"]`, fundo);
    el.addEventListener('click', async () => {
      if (!b.acao) return fecharModal();
      el.disabled = true;
      try { const r = await b.acao(fundo); if (r !== false) fecharModal(); } catch (e) { toast(e.message, 'erro'); } finally { el.disabled = false; }
    });
  });
  if (aoAbrir) aoAbrir(fundo);
  const f = $('[autofocus]', fundo); if (f) setTimeout(() => { f.focus(); if (f.select) f.select(); }, 50);
  return fundo;
}
function fecharModal() { const m = $('#modal'); if (m) m.remove(); }
function confirmar(texto, { titulo = 'Confirmar', sim = 'Confirmar', perigo = false } = {}) {
  return new Promise((ok) => {
    modal({
      titulo, corpo: `<p>${texto}</p>`,
      botoes: [{ texto: 'Voltar', acao: () => ok(false) }, { texto: sim, classe: perigo ? 'perigo cheio' : 'primario', acao: () => ok(true) }],
    });
  });
}

// ============================================================ início
async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('online', () => { S.online = true; atualizarTopo(); sincronizarFila(); });
  window.addEventListener('offline', () => { S.online = false; atualizarTopo(); });
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { S.ultimaAtividade = Date.now(); }, { passive: true }));
  document.addEventListener('keydown', atalhos);
  window.addEventListener('hashchange', () => renderizar());
  api('segmentos').then((d) => { UNIDADES = d.unidades; guardar('vendai_segmentos', d); }).catch(() => {
    const c = ler('vendai_segmentos'); if (c) UNIDADES = c.unidades;
  });
  const mConvite = location.hash.match(/^#convite=([A-Za-z0-9_-]{20,100})$/);
  if (mConvite) {
    history.replaceState(null, '', '/');
    try {
      const c = await api('convite/' + mConvite[1]);
      CONVITE = { token: mConvite[1], nota: c.nota };
      mostrarEntrada(null, 'criar');
    } catch (e) { mostrarEntrada(e.message); }
    return;
  }
  try {
    const s = await api('sessao');
    aplicarSessao(s);
    montarPainel();
    if (s.bloqueada) mostrarBloqueio();
  } catch (e) {
    const cache = ler('vendai_sessao');
    if (e.offline && cache) { aplicarSessao(cache); montarPainel(); toast('Você está sem internet. As vendas ficam guardadas e sincronizam depois.'); }
    else mostrarEntrada();
  }
  setInterval(vigiarInatividade, 20000);
  setInterval(() => {
    if (!S.usuario || S.bloqueada) return;
    if (!garcom()) verificarPedidos();
    sincronizarFila();
    if (telaAtual() === 'mesas' && !$('#modal')) atualizarMesas();
  }, 20000);
}

function aplicarSessao(s) {
  S.usuario = s.usuario; S.loja = s.loja; S.ia = s.ia; S.fotos = s.fotos; S.instalacao = s.instalacao || 'nuvem';
  S.inatividadeMin = s.inatividade_min || 15;
  guardar('vendai_sessao', { usuario: s.usuario, loja: s.loja, ia: s.ia, fotos: s.fotos, inatividade_min: s.inatividade_min, instalacao: s.instalacao });
}

function atalhos(e) {
  if (e.key === 'Escape' && $('#modal')) { fecharModal(); return; }
  if (S.bloqueada || !S.usuario) return;
  if (e.key === 'F2' && telaAtual() === 'vender') { e.preventDefault(); if (!$('#modal')) finalizarVenda(); }
}

// ============================================================ inatividade / PIN
let ultimoPing = 0;
function vigiarInatividade() {
  if (!S.usuario || S.bloqueada) return;
  const parado = Date.now() - S.ultimaAtividade;
  if (parado > S.inatividadeMin * 60000) {
    mostrarBloqueio();
    if (S.online) api('bloquear', { metodo: 'POST', corpo: {} }).catch(() => {});
    return;
  }
  // avisa o servidor que está em uso (no máximo a cada 4 min e só se mexeram na tela)
  if (S.online && parado < 4 * 60000 && Date.now() - ultimoPing > 4 * 60000) {
    ultimoPing = Date.now();
    api('ping', { metodo: 'POST', corpo: {} }).catch(() => {});
  }
}

async function hashLocal(pin, saltB64) {
  if (!globalThis.crypto?.subtle) return null; // rede interna sem HTTPS: sem conferência de PIN offline
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 50000 }, k, 256);
  return { hash: btoa(String.fromCharCode(...new Uint8Array(bits))), salt: btoa(String.fromCharCode(...salt)) };
}

function mostrarBloqueio() {
  if (!S.usuario || $('.tela-bloqueio')) { S.bloqueada = !!S.usuario; return; }
  S.bloqueada = true;
  fecharModal();
  let pin = '';
  const el = document.createElement('div');
  el.className = 'tela-bloqueio';
  el.innerHTML = `<div class="caixa-pin">
    ${logoVendai()}
    <div class="cadeado">${ic('lock')}</div>
    <p style="margin:0 0 .2rem;font-weight:700">Tela bloqueada</p>
    <p class="pequeno" style="color:#9ca3af;margin:0">${esc(S.usuario.nome)} · digite seu PIN</p>
    <div class="pin-pontos">${'<span></span>'.repeat(6)}</div>
    <p class="pequeno" id="pin-msg" style="color:#fca5a5;min-height:1.2em"></p>
    <div class="teclado">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
      <button data-x="apagar">⌫</button><button data-n="0">0</button><button data-x="ok">OK</button>
    </div>
    <button class="bt fantasma" id="pin-sair" style="color:#9ca3af;margin-top:1.2rem">Entrar com outro usuário</button>
  </div>`;
  document.body.appendChild(el);
  const pontos = () => $$('.pin-pontos span', el).forEach((s, i) => s.classList.toggle('cheio', i < pin.length));
  const enviar = async () => {
    if (pin.length < 4) return;
    const msg = $('#pin-msg', el);
    msg.textContent = '';
    try {
      if (S.online) {
        await api('desbloquear', { metodo: 'POST', corpo: { pin } });
        guardar(`vendai_pin_${S.usuario.id}`, await hashLocal(pin));
      } else {
        const local = ler(`vendai_pin_${S.usuario.id}`);
        if (!local) throw new Error('Sem internet. Conecte para desbloquear.');
        const h = await hashLocal(pin, local.salt);
        if (!h) throw new Error('Sem conexão com o servidor. Tente de novo.');
        if (h.hash !== local.hash) throw new Error('PIN incorreto.');
      }
      el.remove(); S.bloqueada = false; S.ultimaAtividade = Date.now(); renderizar();
    } catch (e) {
      pin = ''; pontos(); msg.textContent = e.message;
      if (e.status === 401) { el.remove(); S.bloqueada = false; }
    }
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.n && pin.length < 6) { pin += b.dataset.n; pontos(); if (pin.length === 6) enviar(); }
    if (b.dataset.x === 'apagar') { pin = pin.slice(0, -1); pontos(); }
    if (b.dataset.x === 'ok') enviar();
  });
  el.tabIndex = -1; el.focus();
  el.addEventListener('keydown', (e) => {
    if (/^\d$/.test(e.key) && pin.length < 6) { pin += e.key; pontos(); if (pin.length === 6) enviar(); }
    if (e.key === 'Backspace') { pin = pin.slice(0, -1); pontos(); }
    if (e.key === 'Enter') enviar();
  });
  $('#pin-sair', el).addEventListener('click', async () => { await sair(); el.remove(); S.bloqueada = false; });
}

async function sair() {
  try { await api('logout', { metodo: 'POST', corpo: {} }); } catch { /* segue */ }
  S.usuario = null; localStorage.removeItem('vendai_sessao');
  mostrarEntrada();
}

// ============================================================ login / cadastro
let SEGMENTOS = [];
let CONVITE = null;
function mostrarEntrada(mensagem, aba = 'entrar') {
  document.title = 'VendAI by TAK Dev';
  $('#app').innerHTML = `<div class="tela-entrada">
    <section class="entrada-lado">
      ${logoVendai()}
      <h1>Venda, controle o estoque e receba pedidos online num só lugar.</h1>
      <p>Escolha o tipo do seu negócio e comece com um catálogo pronto. Funciona para lanchonete, mercado, hortifruti, material de construção, pet shop, loja de roupas e muito mais.</p>
      <ul>
        <li>${ic('check')}Caixa (PDV) rápido, até sem internet</li>
        <li>${ic('check')}Venda por unidade, quilo, metro, m², fardo…</li>
        <li>${ic('check')}Cardápio ou loja online com pedido pelo WhatsApp</li>
        <li>${ic('check')}Relatórios com assistente de inteligência artificial</li>
      </ul>
      <span class="rodape assinatura">uma solução ${logoTak()}</span>
    </section>
    <section class="entrada-form"><div class="caixa-form">
      ${CONVITE ? `<div class="abas"><button data-aba="entrar">Entrar</button><button data-aba="criar">Criar minha loja</button></div>` : '<h2 style="margin-bottom:1rem">Entrar</h2>'}
      ${mensagem ? `<div class="aviso">${esc(mensagem)}</div>` : ''}
      <div id="form-entrada"></div>
      ${CONVITE ? '' : `<p class="suave pequeno" style="margin-top:1.5rem;text-align:center">Quer usar o VendAI na sua loja?<br>
        <a href="https://wa.me/5567976011298?text=${encodeURIComponent('Olá! Quero conhecer o VendAI para a minha loja.')}" target="_blank">Fale com a TAK Dev e peça seu convite</a></p>`}
    </div></section>
  </div>`;
  const abrir = (qual) => {
    $$('.abas button').forEach((x) => x.classList.toggle('ativo', x.dataset.aba === qual));
    qual === 'criar' ? formCadastro(1) : formLogin();
  };
  $$('.abas button').forEach((b) => b.addEventListener('click', () => abrir(b.dataset.aba)));
  abrir(CONVITE ? aba : 'entrar');
}

function formLogin() {
  const f = $('#form-entrada');
  f.innerHTML = `<form id="f-login">
    <label class="campo"><span>E-mail ou usuário</span><input class="entrada" name="login" autocomplete="username" autocapitalize="none" required autofocus></label>
    <label class="campo"><span>Senha</span><input class="entrada" type="password" name="senha" autocomplete="current-password" required></label>
    <button class="bt primario grande bloco" type="submit">Entrar</button>
  </form>`;
  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('button[type=submit]', e.target); b.disabled = true;
    try {
      await api('login', { metodo: 'POST', corpo: { login: e.target.login.value.trim(), senha: e.target.senha.value } });
      const s = await api('sessao');
      aplicarSessao(s); montarPainel();
    } catch (err) { toast(err.message, 'erro'); } finally { b.disabled = false; }
  });
  setTimeout(() => $('#f-login [name=login]')?.focus(), 50);
}

const cad = { loja_nome: '', slug: '', whatsapp: '', cidade: '', nome: '', email: '', senha: '', pin: '' };

// Cadastro pelo convite: 1) dados da loja  2) dados de acesso.
// O ramo de atendimento é escolhido depois, no primeiro login (tela de boas-vindas).
async function formCadastro(passo) {
  const f = $('#form-entrada');
  const barra = `<div class="passos">${[1, 2].map((i) => `<span class="${i <= passo ? 'feito' : ''}"></span>`).join('')}</div>`;
  if (passo === 1) {
    f.innerHTML = `${barra}${CONVITE?.nota ? `<p class="etiqueta laranja" style="margin-bottom:.6rem">Convite: ${esc(CONVITE.nota)}</p>` : ''}<h3>Sua loja</h3>
      <form id="f2">
        <label class="campo"><span>Nome da loja</span><input class="entrada" name="loja_nome" value="${esc(cad.loja_nome)}" required maxlength="80" autofocus></label>
        <label class="campo"><span>Endereço da loja online</span>
          <div class="prefixo"><span class="pre">${esc(location.host)}/</span><input class="entrada" name="slug" value="${esc(cad.slug)}" required maxlength="40" pattern="[a-z0-9\\-]{3,40}"></div>
          <div class="dica" id="slug-msg">Só letras minúsculas, números e hífen.</div></label>
        <div class="linha">
          <label class="campo"><span>WhatsApp da loja</span><input class="entrada" name="whatsapp" value="${esc(cad.whatsapp)}" inputmode="tel" placeholder="(67) 99999-9999"></label>
          <label class="campo"><span>Cidade</span><input class="entrada" name="cidade" value="${esc(cad.cidade)}" maxlength="80"></label>
        </div>
        <button class="bt primario grande bloco" type="submit">Continuar</button>
      </form>`;
    const fm = $('#f2');
    let slugEditado = !!cad.slug;
    let timer;
    const checar = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const v = fm.slug.value;
        if (v.length < 3) return;
        try {
          const r = await api('slug-disponivel?slug=' + encodeURIComponent(v));
          $('#slug-msg').innerHTML = r.disponivel ? `<span style="color:var(--verde-texto)">${ic('check', 'ic-p')} ${esc(location.host)}/${esc(r.slug)} está livre</span>`
            : '<span style="color:var(--vermelho)">Esse endereço já está em uso. Tente outro.</span>';
        } catch { /* sem rede */ }
      }, 350);
    };
    const slugar = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    fm.loja_nome.addEventListener('input', () => { if (!slugEditado) { fm.slug.value = slugar(fm.loja_nome.value); checar(); } });
    fm.slug.addEventListener('input', () => { slugEditado = true; fm.slug.value = slugar(fm.slug.value).replace(/-$/, '') + (fm.slug.value.endsWith('-') ? '-' : ''); checar(); });
    if (cad.slug) checar();
    fm.addEventListener('submit', (e) => {
      e.preventDefault();
      Object.assign(cad, { loja_nome: fm.loja_nome.value.trim(), slug: slugar(fm.slug.value), whatsapp: fm.whatsapp.value, cidade: fm.cidade.value });
      formCadastro(2);
    });
    return;
  }
  f.innerHTML = `${barra}<h3>Seus dados de acesso</h3>
    <form id="f3">
      <label class="campo"><span>Seu nome</span><input class="entrada" name="nome" value="${esc(cad.nome)}" required maxlength="80" autofocus></label>
      <label class="campo"><span>E-mail</span><input class="entrada" type="email" name="email" value="${esc(cad.email)}" required autocomplete="username"></label>
      <label class="campo"><span>Senha</span><input class="entrada" type="password" name="senha" minlength="8" required autocomplete="new-password"><div class="dica">Mínimo de 8 caracteres.</div></label>
      <label class="campo"><span>PIN de 4 a 6 números</span><input class="entrada" type="password" name="pin" inputmode="numeric" pattern="\\d{4,6}" maxlength="6" required autocomplete="off">
        <div class="dica">Usado para desbloquear a tela do caixa depois de 15 minutos parado, sem digitar a senha toda.</div></label>
      <div class="linha"><button type="button" class="bt grande" id="volta">Voltar</button><button class="bt primario grande" type="submit">Criar minha loja</button></div>
    </form>`;
  $('#volta').addEventListener('click', () => formCadastro(1));
  $('#f3').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fm = e.target;
    Object.assign(cad, { nome: fm.nome.value.trim(), email: fm.email.value.trim(), senha: fm.senha.value, pin: fm.pin.value });
    const b = $('button[type=submit]', fm); b.disabled = true; b.textContent = 'Criando…';
    try {
      await api('cadastro', { metodo: 'POST', corpo: { ...cad, convite: CONVITE?.token } });
      CONVITE = null;
      const s = await api('sessao');
      aplicarSessao(s);
      guardar(`vendai_pin_${s.usuario.id}`, await hashLocal(cad.pin));
      cad.senha = ''; cad.pin = '';
      location.hash = '#vender';
      montarPainel();
    } catch (err) { toast(err.message, 'erro'); b.disabled = false; b.textContent = 'Criar minha loja'; }
  });
}

// ============================================================ painel
const TELAS = [
  { id: 'mesas', n: 'Mesas', ic: 'utensils', mesas: true, garcom: true },
  { id: 'vender', n: 'Vender', ic: 'shopping-cart' },
  { id: 'cozinha', n: 'Cozinha', ic: 'utensils-crossed', mesas: true, garcom: true },
  { id: 'pedidos', n: 'Pedidos', ic: 'smartphone' },
  { id: 'produtos', n: 'Produtos', ic: 'package' },
  { id: 'caixa', n: 'Caixa', ic: 'wallet' },
  { id: 'relatorios', n: 'Relatórios', ic: 'chart-column', gestao: true },
  { id: 'assistente', n: 'Assistente', ic: 'sparkles', gestao: true },
  { id: 'ajustes', n: 'Ajustes', ic: 'settings', garcom: true },
  { id: 'plataforma', n: 'Plataforma', ic: 'shield', admin: true },
];
const garcom = () => S.usuario?.papel === 'garcom';
const podeVer = (t) => (!t.gestao || gestao()) && (!t.admin || S.usuario?.admin) && (!t.mesas || S.loja?.usa_mesas) && (!garcom() || t.garcom);
const telaAtual = () => {
  const t = location.hash.slice(1);
  if (TELAS.some((x) => x.id === t && podeVer(x))) return t;
  return garcom() || (S.loja?.usa_mesas && modoTela() === 'cardapio') ? 'mesas' : 'vender';
};

function montarPainel() {
  document.title = 'VendAI by TAK Dev';
  $('#app').innerHTML = `
    <header class="topo">
      ${logoVendai()}
      <span class="loja-nome">${esc(S.loja.nome)}</span>
      <span class="espaco"></span>
      <span class="status-rede" id="rede" role="status" aria-live="polite"></span>
      <button class="bt icone" id="bt-bloq" title="Bloquear tela" aria-label="Bloquear tela">${ic('lock')}</button>
      <button class="bt usuario" id="bt-sair" title="Sair"><span class="so-desktop">${ic('user')}<span class="nome">${esc(S.usuario.nome.split(' ')[0])}</span><span class="sep"></span></span>${ic('log-out', 'ic-p')}Sair</button>
    </header>
    <div class="casca">
      <nav class="menu"><div id="menu"></div><div class="menu-rodape">${logoTak('', 'height:46px')}</div></nav>
      <main class="conteudo" id="tela"></main>
    </div>`;
  // no modo balcão (varejo) o foco é produto e caixa; pedidos online ficam depois
  const ordem = S.loja.modo_tela === 'balcao' ? ['vender', 'mesas', 'cozinha', 'produtos', 'caixa', 'pedidos']
    : S.loja.usa_mesas ? ['mesas', 'vender', 'cozinha', 'pedidos', 'produtos', 'caixa'] : ['vender', 'pedidos', 'produtos', 'caixa'];
  const telas = [...TELAS].sort((a, b) => (ordem.indexOf(a.id) + 1 || 99) - (ordem.indexOf(b.id) + 1 || 99));
  $('#menu').innerHTML = telas.filter(podeVer).map((t) =>
    `<a href="#${t.id}" data-t="${t.id}">${ic(t.ic)}<span>${t.n}</span>${t.id === 'pedidos' ? '<span class="bolinha oculto" id="bolinha"></span>' : ''}</a>`).join('');
  $('#bt-sair').addEventListener('click', async () => { if (await confirmar('Deseja sair do VendAI neste aparelho?', { sim: 'Sair' })) sair(); });
  $('#bt-bloq').addEventListener('click', () => { mostrarBloqueio(); if (S.online) api('bloquear', { metodo: 'POST', corpo: {} }).catch(() => {}); });
  atualizarTopo();
  carregarCatalogo().then(() => {
    renderizar();
    if (dono() && !S.loja.configurada) mostrarBoasVindas(true);
  });
  if (!garcom()) verificarPedidos();
  sincronizarFila();
}

// ============================================================ BOAS-VINDAS: escolha do ramo de atendimento
const GRUPOS_RAMO = [
  ['alimentacao', 'Alimentação e delivery'], ['peso', 'Venda por peso'], ['varejo', 'Varejo e balcão'],
  ['construcao', 'Construção'], ['outro', 'Outro'],
];
const MODOS = {
  cardapio: { ic: 'utensils-crossed', n: 'Cardápio', d: 'Botões grandes com foto, adicionais e nome do cliente ou mesa. Ideal para quem monta o pedido na hora.' },
  balanca: { ic: 'scale', n: 'Balança', d: 'Ao tocar no produto, abre um teclado grande para digitar o peso. Ideal para hortifruti, açougue e granel.' },
  balcao: { ic: 'scan-barcode', n: 'Balcão', d: 'Lista compacta com leitor de código de barras sempre pronto (use 3*código para quantidade). Ideal para mercado e lojas.' },
};

// ícone de linha de cada ramo (só visual; o emoji continua nos dados do servidor)
const SEG_IC = { lanchonete: 'sandwich', pizzaria: 'pizza', acaiteria: 'ice-cream-bowl', restaurante: 'utensils', padaria: 'croissant',
  mercearia: 'shopping-basket', hortifruti: 'apple', acougue: 'beef', distribuidora: 'beer', material_construcao: 'brick-wall',
  pet_shop: 'paw-print', moda: 'shirt', cosmeticos: 'spray-can', papelaria: 'pencil', outro: 'store' };
const icSeg = (id, cls = 'ic') => ic(SEG_IC[id] || 'store', cls);

async function carregarSegmentos() {
  if (!SEGMENTOS.length) { const d = await api('segmentos'); SEGMENTOS = d.segmentos; UNIDADES = d.unidades; }
  return SEGMENTOS;
}

async function mostrarBoasVindas(primeira = false) {
  await carregarSegmentos();
  $('.boas-vindas')?.remove();
  let ramo = S.loja.configurada ? S.loja.segmento : null;
  let modo = S.loja.modo_tela || 'cardapio';
  const el = document.createElement('div');
  el.className = 'boas-vindas';
  document.body.appendChild(el);
  const passo1 = () => {
    el.innerHTML = `<div class="dentro">
      <div class="topo-bv">${logoVendai()}${primeira ? '' : '<button class="bt" id="bv-fechar">Fechar</button>'}</div>
      <h1>${primeira ? `Bem-vindo, ${esc(S.usuario.nome.split(' ')[0])}! ` : ''}Escolha seu ramo de atendimento</h1>
      <p class="suave">Com isso o VendAI deixa a tela do caixa do jeito mais prático para o seu negócio e pode montar o catálogo inicial para você.</p>
      ${GRUPOS_RAMO.map(([g, titulo]) => {
        const lista = SEGMENTOS.filter((x) => x.grupo === g);
        return lista.length ? `<div class="grupo-ramo"><h3>${titulo}</h3><div class="segmentos">${lista.map((x) => `<button type="button" class="segmento ${ramo === x.id ? 'ativo' : ''}" data-s="${x.id}">
          ${icSeg(x.id)}<span class="n">${esc(x.nome)}</span><span class="q">${esc(x.descricao)}</span></button>`).join('')}</div></div>` : '';
      }).join('')}
      <button class="bt primario grande" id="bv-prox" style="margin-top:1.5rem" ${ramo ? '' : 'disabled'}>Continuar</button>
    </div>`;
    $$('.segmento', el).forEach((b) => b.addEventListener('click', () => {
      ramo = b.dataset.s; modo = SEGMENTOS.find((x) => x.id === ramo).modo;
      $$('.segmento', el).forEach((x) => x.classList.toggle('ativo', x === b)); $('#bv-prox', el).disabled = false;
    }));
    $('#bv-prox', el).addEventListener('click', passo2);
    $('#bv-fechar', el)?.addEventListener('click', () => el.remove());
  };
  const passo2 = () => {
    const seg = SEGMENTOS.find((x) => x.id === ramo);
    const catalogoVazio = S.produtos.length === 0;
    el.innerHTML = `<div class="dentro">
      <div class="topo-bv">${logoVendai()}</div>
      <h1>${icSeg(seg.id, 'ic-g')} ${esc(seg.nome)}</h1>
      <h3 style="margin-top:1.2rem">Como você quer a tela do caixa?</h3>
      <div class="modos">${Object.entries(MODOS).map(([k, m]) => `<button type="button" class="modo ${k === modo ? 'ativo' : ''}" data-m="${k}">
        ${ic(m.ic)}<strong>${m.n}</strong><span>${m.d}</span>${k === seg.modo ? '<br><span class="rec">Recomendado para o seu ramo</span>' : ''}</button>`).join('')}</div>
      ${seg.produtos ? `<label class="check"><input type="checkbox" id="bv-imp" ${catalogoVazio ? 'checked' : ''}> Adicionar o catálogo pronto de ${esc(seg.nome)} (${seg.produtos} produtos com preços sugeridos)</label>` : ''}
      <p class="dica">Dá para trocar tudo isso depois em Ajustes.</p>
      <div class="linha" style="max-width:520px;margin-top:1rem"><button class="bt grande" id="bv-volta">Voltar</button><button class="bt primario grande" id="bv-ok">Começar a vender</button></div>
    </div>`;
    $$('.modo', el).forEach((b) => b.addEventListener('click', () => { modo = b.dataset.m; $$('.modo', el).forEach((x) => x.classList.toggle('ativo', x === b)); }));
    $('#bv-volta', el).addEventListener('click', passo1);
    $('#bv-ok', el).addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const r = await api('loja/configurar', { metodo: 'POST', corpo: { segmento: ramo, modo_tela: modo, importar_catalogo: !!$('#bv-imp', el)?.checked } });
        S.loja = r.loja; guardar('vendai_sessao', { ...ler('vendai_sessao', {}), loja: r.loja });
        localStorage.removeItem('vendai_visao_pdv');
        el.remove();
        location.hash = '#vender';
        montarPainel();
        toast(r.importados ? `Pronto! ${r.importados} produtos adicionados. Revise os preços em Produtos.` : 'Pronto! Tela ajustada para o seu ramo.', 'ok');
      } catch (err) { toast(err.message, 'erro'); e.target.disabled = false; }
    });
  };
  passo1();
}

function atualizarTopo() {
  const el = $('#rede'); if (!el) return;
  const fila = S.loja ? filaOffline().length : 0;
  el.className = 'status-rede' + (S.online ? (fila || sincronizando ? ' sinc' : '') : ' off');
  el.textContent = S.online ? (fila ? `Sincronizando ${fila}…` : 'Online') : `Sem internet${fila ? ` · ${fila} na fila` : ''}`;
}

function renderizar() {
  if (!S.usuario || !$('#tela')) return;
  const t = telaAtual();
  $$('#menu a').forEach((a) => a.classList.toggle('ativo', a.dataset.t === t));
  const tela = $('#tela');
  tela.classList.remove('entra'); void tela.offsetWidth; tela.classList.add('entra');
  tela.innerHTML = '';
  if (t !== 'cozinha') pararCozinha();
  if (t !== 'mesas') COMANDA.id = null;
  ({ mesas: telaMesas, cozinha: telaCozinha, vender: telaVender, pedidos: telaPedidos, produtos: telaProdutos, caixa: telaCaixa, relatorios: telaRelatorios, assistente: telaAssistente, ajustes: telaAjustes, plataforma: telaPlataforma })[t](tela);
  window.scrollTo(0, 0);
}

const esqueleto = () => '<div class="esq-tela" aria-busy="true" aria-label="Carregando"><span class="esq"></span><span class="esq"></span><span class="esq"></span></div>';

async function carregarCatalogo() {
  const chave = `vendai_catalogo_${S.loja.slug}`;
  try {
    const [p, c] = await Promise.all([api('produtos'), api('categorias')]);
    S.produtos = p.produtos; S.categorias = c.categorias;
    guardar(chave, { produtos: S.produtos, categorias: S.categorias });
  } catch (e) {
    const cache = ler(chave);
    if (cache) { S.produtos = cache.produtos; S.categorias = cache.categorias; }
    if (!e.offline && e.status !== 423) toast(e.message, 'erro');
  }
}

const nomeCat = (id) => S.categorias.find((c) => c.id === id)?.nome || 'Sem categoria';
// cor fixa por categoria (a mesma categoria sempre ganha a mesma cor) e inicial no lugar da foto
const CORES_CAT = ['#2f6bff', '#16a34a', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#0d9488', '#7c3aed', '#ea580c', '#4f46e5'];
const corCat = (id) => (id ? CORES_CAT[Math.abs(Number(id)) % CORES_CAT.length] : '#6b7280');
const inicialProd = (p) => esc((String(p.nome || '?').trim()[0] || '?').toUpperCase());
const imgProduto = (p, classe = 'img') => p.foto
  ? `<div class="${classe}" style="background-image:url('${esc(p.foto)}')"></div>`
  : `<div class="${classe} ini" style="--c:${corCat(p.categoria_id)}" aria-hidden="true">${inicialProd(p)}</div>`;

// ============================================================ VENDER (PDV)
async function telaVender(tela) {
  tela.innerHTML = `
    <div class="pdv">
      <div>
        <div id="aviso-caixa"></div>
        <div class="pdv-topo">
          <div class="busca">${ic('scan-barcode')}<input class="entrada" id="busca" placeholder="${modoTela() === 'balcao' ? 'Leia o código de barras ou digite o nome' : 'Buscar produto ou ler código de barras'}" autocomplete="off" value="${esc(S.busca)}" aria-label="Buscar produto ou ler código de barras"></div>
          <div class="alternar-visao" role="group" aria-label="Ver produtos em grade ou lista"><button data-v="grade" class="${visaoPDV() === 'grade' ? 'ativo' : ''}" title="Grade" aria-label="Ver em grade">${ic('layout-grid')}</button><button data-v="lista" class="${visaoPDV() === 'lista' ? 'ativo' : ''}" title="Lista" aria-label="Ver em lista">${ic('list')}</button></div>
        </div>
        <div class="atalhos" aria-label="Atalhos do teclado"><span><kbd>Enter</kbd> adiciona o produto buscado</span><span><kbd>3*</kbd>código = 3 unidades</span><span><kbd>F2</kbd> finaliza a venda</span><span><kbd>Esc</kbd> fecha janelas</span></div>
        <div class="chips" id="chips"></div>
        <div id="grade"></div>
      </div>
      <div class="cartao carrinho" id="carrinho"></div>
    </div>
    <button class="bt primario grande carrinho-flutuante oculto" id="ver-carrinho"></button>`;
  S.totalMostrado = totalVenda();
  const busca = $('#busca');
  busca.addEventListener('input', () => { S.busca = busca.value; desenharGrade(); });
  busca.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    let v = busca.value.trim();
    if (!v) return;
    // "3*código" ou "1,5*código" = quantidade antes do código
    let qtd = null;
    const m = v.match(/^(\d+(?:[.,]\d+)?)\s*[*xX]\s*(.+)$/);
    if (m) { qtd = lerNum(m[1]); v = m[2].trim(); }
    const porCodigo = S.produtos.find((p) => p.codigo_barras && p.codigo_barras === v);
    const t = v.toLowerCase();
    const lista = m ? S.produtos.filter((p) => p.nome.toLowerCase().includes(t)) : filtrarProdutos();
    const alvo = porCodigo || (lista.length === 1 ? lista[0] : null);
    if (alvo) { adicionarProduto(alvo, qtd); busca.value = ''; S.busca = ''; desenharGrade(); }
    else if (!lista.length) toast('Nenhum produto encontrado.', 'erro');
  });
  $$('.alternar-visao button', tela).forEach((b) => b.addEventListener('click', () => {
    guardar('vendai_visao_pdv', b.dataset.v);
    $$('.alternar-visao button', tela).forEach((x) => x.classList.toggle('ativo', x === b));
    desenharGrade();
  }));
  $('#ver-carrinho').addEventListener('click', () => $('#carrinho').scrollIntoView({ behavior: 'smooth' }));
  desenharChips(); desenharGrade(); desenharCarrinho();
  if (matchMedia('(min-width: 1061px)').matches) busca.focus();
  await atualizarCaixa();
}

const modoTela = () => S.loja?.modo_tela || 'cardapio';
const visaoPDV = () => ler('vendai_visao_pdv', null) || (modoTela() === 'balcao' ? 'lista' : 'grade');

async function atualizarCaixa() {
  if (S.online) {
    try { const c = await api('caixa'); S.caixa = c.caixa; } catch { /* mantém o último */ }
  }
  const av = $('#aviso-caixa');
  if (!av) return;
  av.innerHTML = S.caixa === null && S.online
    ? `<div class="caixa-fechado" role="status"><span class="circ">${ic('wallet')}</span><span class="tx"><strong>Caixa fechado</strong><span>Abra o caixa para começar a vender.</span></span><button class="bt primario" id="abrir-cx">Abrir caixa</button></div>` : '';
  $('#abrir-cx')?.addEventListener('click', () => modalAbrirCaixa(() => atualizarCaixa()));
}

function filtrarProdutos() {
  const t = S.busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return S.produtos.filter((p) => {
    if (S.filtroCat && p.categoria_id !== S.filtroCat) return false;
    if (!t) return true;
    const n = p.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return n.includes(t) || (p.codigo_barras || '').includes(t);
  });
}

function desenharChips() {
  const el = $('#chips');
  el.innerHTML = `<button class="chip ${!S.filtroCat ? 'ativo' : ''}" data-c="">Todos</button>` +
    S.categorias.map((c) => `<button class="chip ${S.filtroCat === c.id ? 'ativo' : ''}" data-c="${c.id}"><span class="pt" style="--c:${corCat(c.id)}"></span>${esc(c.nome)}</button>`).join('');
  $$('.chip', el).forEach((b) => b.addEventListener('click', () => { S.filtroCat = b.dataset.c ? Number(b.dataset.c) : null; desenharChips(); desenharGrade(); }));
}

function desenharGrade() {
  const el = $('#grade'); if (!el) return;
  const lista = filtrarProdutos();
  if (!lista.length) {
    el.className = '';
    el.innerHTML = `<div class="vazio" style="grid-column:1/-1"><span class="circ">${ic('search')}</span>${S.produtos.length ? 'Nenhum produto encontrado.' : 'Nenhum produto cadastrado ainda.'}
      ${gestao() ? '<br><a href="#produtos">Cadastrar produtos</a>' : ''}</div>`;
    return;
  }
  if (visaoPDV() === 'lista') {
    el.className = 'produtos-lista';
    el.innerHTML = lista.slice(0, 300).map((p) => {
      const baixo = p.controla_estoque && p.estoque <= p.estoque_minimo;
      return `<button class="linha-prod" data-id="${p.id}">${imgProduto(p, 'mini')}<span style="min-width:0"><span class="n">${esc(p.nome)}</span><span class="c">${esc(nomeCat(p.categoria_id))}${p.codigo_barras ? ' · ' + esc(p.codigo_barras) : ''}</span></span>
        <span class="e ${baixo ? 'baixo' : ''}">${p.controla_estoque ? fmtQtd(p.estoque, p.unidade) : ''}</span>
        <span class="p">${brl(p.preco)}<span class="c"> /${SIGLA[p.unidade] || p.unidade}</span></span></button>`;
    }).join('');
    $$('.linha-prod', el).forEach((b) => b.addEventListener('click', () => adicionarProduto(S.produtos.find((p) => p.id === Number(b.dataset.id)))));
    return;
  }
  el.className = 'produtos-grade';
  el.innerHTML = lista.slice(0, 300).map((p) => {
    const baixo = p.controla_estoque && p.estoque <= p.estoque_minimo;
    return `<button class="produto-bloco" data-id="${p.id}">${imgProduto(p)}
      <div class="info"><span class="nome">${esc(p.nome)}</span>
      ${p.controla_estoque ? `<span class="estq ${baixo ? 'baixo' : ''}">Estoque: ${fmtQtd(p.estoque, p.unidade)}</span>` : ''}
      <span class="preco">${brl(p.preco)}<span class="suave pequeno" style="font-weight:500"> /${SIGLA[p.unidade] || p.unidade}</span></span></div></button>`;
  }).join('');
  $$('.produto-bloco', el).forEach((b) => b.addEventListener('click', () => adicionarProduto(S.produtos.find((p) => p.id === Number(b.dataset.id)))));
}

function adicionarProduto(p, qtd = null) {
  if (!p) return;
  const temAdic = p.adicionais && p.adicionais.length;
  if (!(qtd > 0) && (fracionada(p.unidade) || temAdic)) { modalItem(p); return; }
  if (qtd > 0 && temAdic && modoTela() === 'cardapio') { modalItem(p); return; }
  const q = qtd > 0 ? (fracionada(p.unidade) ? n3(qtd) : Math.round(qtd)) : 1;
  const existente = S.carrinho.find((i) => i.produto_id === p.id && !i.adicionais.length && !i.observacao);
  if (existente) { existente.quantidade = n3(existente.quantidade + q); S.destaque = existente.chave; }
  else { const chave = uuid(); S.carrinho.push({ chave, produto_id: p.id, nome: p.nome, unidade: p.unidade, preco: p.preco, quantidade: q, adicionais: [], observacao: '' }); S.destaque = chave; }
  desenharCarrinho();
  if (modoTela() === 'balcao') setTimeout(() => $('#busca')?.focus(), 30);
}

function precoComAdicionais(p, idx) { return n2(p.preco + idx.reduce((s, i) => s + (p.adicionais[i]?.preco || 0), 0)); }

function modalItem(p, item, destino) {
  const frac = fracionada(p.unidade);
  const pesoGrande = frac && modoTela() === 'balanca';
  const sel = new Set(item ? item.adicionais : []);
  modal({
    titulo: p.nome,
    corpo: `<p class="suave">${brl(p.preco)} por ${UNIDADES[p.unidade]?.nome.toLowerCase() || p.unidade}</p>
      <label class="campo"><span>Quantidade ${frac ? `(${SIGLA[p.unidade]})` : ''}</span>
        <input class="entrada ${pesoGrande ? 'qtd-grande' : ''}" id="mi-q" inputmode="decimal" value="${item ? String(item.quantidade).replace('.', ',') : (frac ? '' : '1')}" autofocus placeholder="${frac ? 'Ex.: 1,250' : '1'}"></label>
      ${pesoGrande ? `<div class="teclado-peso">${['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '⌫'].map((k) => `<button type="button" data-k="${k}" ${k === '⌫' ? 'aria-label="Apagar"' : ''}>${k}</button>`).join('')}</div>` : ''}
      ${p.adicionais?.length ? `<h3 style="margin-top:.5rem">Adicionais</h3>${p.adicionais.map((a, i) => `<label class="check"><input type="checkbox" value="${i}" ${sel.has(i) ? 'checked' : ''}> ${esc(a.nome)} <span class="suave">+ ${brl(a.preco)}</span></label>`).join('')}` : ''}
      <label class="campo"><span>Observação</span><input class="entrada" id="mi-obs" maxlength="140" value="${esc(item?.observacao || '')}" placeholder="Opcional"></label>
      <div class="totais"><div class="lin"><span>Total do item</span><strong id="mi-total">—</strong></div></div>`,
    botoes: [{ texto: 'Cancelar' }, {
      texto: item ? 'Atualizar' : 'Adicionar', classe: 'primario', acao: (m) => {
        const q = lerNum($('#mi-q', m).value);
        if (!(q > 0)) { toast('Informe a quantidade.', 'erro'); return false; }
        const adic = $$('input[type=checkbox]:checked', m).map((c) => Number(c.value));
        const dados = {
          produto_id: p.id, nome: p.nome, unidade: p.unidade, preco: precoComAdicionais(p, adic),
          quantidade: frac ? n3(q) : Math.round(q), adicionais: adic, observacao: $('#mi-obs', m).value.trim(),
        };
        if (destino) { destino(dados); return; }
        if (item) { Object.assign(item, dados); S.destaque = item.chave; } else { const chave = uuid(); S.carrinho.push({ chave, ...dados }); S.destaque = chave; }
        desenharCarrinho();
        setTimeout(() => $('#busca')?.focus(), 60);
      },
    }],
    aoAbrir: (m) => {
      const calc = () => {
        const q = lerNum($('#mi-q', m).value);
        const adic = $$('input[type=checkbox]:checked', m).map((c) => Number(c.value));
        $('#mi-total', m).textContent = q > 0 ? brl(precoComAdicionais(p, adic) * q) : '—';
      };
      m.addEventListener('input', calc); calc();
      $$('.teclado-peso button', m).forEach((b) => b.addEventListener('click', () => {
        const inp = $('#mi-q', m); const k = b.dataset.k;
        if (k === '⌫') inp.value = inp.value.slice(0, -1);
        else if (k === ',') { if (!inp.value.includes(',')) inp.value = (inp.value || '0') + ','; }
        else inp.value += k;
        calc();
      }));
      $('#mi-q', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('[data-b="1"]', m).click(); });
    },
  });
}

const subtotal = () => n2(S.carrinho.reduce((s, i) => s + n2(i.preco * i.quantidade), 0));
const totalVenda = () => n2(Math.max(0, subtotal() - S.desconto));

function desenharCarrinho() {
  const el = $('#carrinho'); if (!el) return;
  if (S.desconto > subtotal()) S.desconto = subtotal();
  const qtdItens = S.carrinho.length;
  const destaque = S.destaque; S.destaque = null;
  el.innerHTML = `
    <div class="cab-venda"><h3>Venda atual${qtdItens ? `<span class="qtd-itens">${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}</span>` : ''}</h3>
      ${qtdItens ? `<button class="bt fantasma mini" id="limpar">${ic('trash-2', 'ic-p')} Limpar</button>` : ''}</div>
    ${modoTela() === 'cardapio' ? `<div class="cliente-venda"><input class="entrada" id="cli-venda" placeholder="Nome do cliente ou mesa (opcional)" maxlength="80" value="${esc(S.clienteVenda || '')}" aria-label="Nome do cliente ou mesa"></div>` : ''}
    <div class="itens">${qtdItens ? S.carrinho.map((i) => {
      const p = S.produtos.find((x) => x.id === i.produto_id);
      const ad = i.adicionais.length && p ? i.adicionais.map((x) => p.adicionais[x]?.nome).filter(Boolean).join(', ') : '';
      return `<div class="item-carrinho${i.chave === destaque ? ' novo' : ''}" data-k="${i.chave}">
        <span class="n">${esc(i.nome)}</span><span class="t">${brl(i.preco * i.quantidade)}</span>
        ${ad || i.observacao ? `<span class="ad">${esc([ad, i.observacao].filter(Boolean).join(' · '))}</span>` : ''}
        <div class="qtd"><button data-a="menos" aria-label="Diminuir">${ic('minus', 'ic-p')}</button><span class="v" data-a="editar" title="Editar quantidade">${fmtQtd(i.quantidade, i.unidade)}</span><button data-a="mais" aria-label="Aumentar">${ic('plus', 'ic-p')}</button>
          <span class="suave pequeno num">× ${brl(i.preco)}</span></div>
        <button class="bt fantasma mini" data-a="remover" title="Remover" aria-label="Remover ${esc(i.nome)}">${ic('trash-2', 'ic-p')}</button>
      </div>`;
    }).join('') : `<div class="vazio"><span class="circ">${ic('shopping-cart')}</span><strong>Nenhum item ainda</strong>${modoTela() === 'balcao' ? 'Leia o código de barras ou toque num produto' : 'Toque nos produtos para adicionar'}</div>`}</div>
    <div class="totais">
      <div class="lin"><span class="suave">Subtotal</span><span class="num">${brl(subtotal())}</span></div>
      <div class="lin"><a href="#" id="desc">${S.desconto ? `${ic('percent', 'ic-p')} Desconto` : `${ic('tag', 'ic-p')} Dar desconto`}</a><span class="num">${S.desconto ? '− ' + brl(S.desconto) : ''}</span></div>
      <div class="lin grande"><span class="rot">Total</span><span class="total num" id="total-venda" aria-live="polite">${brl(S.totalMostrado ?? totalVenda())}</span></div>
      <button class="bt primario grande bloco" id="finalizar" ${qtdItens ? '' : 'disabled'}><span>Finalizar venda</span><kbd>F2</kbd></button>
    </div>`;
  contarTotal(totalVenda());
  $('#limpar')?.addEventListener('click', async () => { if (await confirmar('Limpar todos os itens desta venda?', { sim: 'Limpar', perigo: true })) { S.carrinho = []; S.desconto = 0; desenharCarrinho(); } });
  $('#desc').addEventListener('click', (e) => { e.preventDefault(); if (qtdItens) modalDesconto(); });
  $('#finalizar').addEventListener('click', finalizarVenda);
  $('#cli-venda')?.addEventListener('input', (e) => { S.clienteVenda = e.target.value; });
  $$('.item-carrinho', el).forEach((linha) => linha.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const item = S.carrinho.find((i) => i.chave === linha.dataset.k);
    const p = S.produtos.find((x) => x.id === item.produto_id);
    const passo = fracionada(item.unidade) ? 0.1 : 1;
    if (a === 'mais') item.quantidade = n3(item.quantidade + passo);
    if (a === 'menos') item.quantidade = n3(item.quantidade - passo);
    if (a === 'remover' || item.quantidade <= 0) S.carrinho = S.carrinho.filter((i) => i !== item);
    if (a === 'editar' && p) { modalItem(p, item); return; }
    desenharCarrinho();
  }));
  $('.item-carrinho.novo', el)?.scrollIntoView({ block: 'nearest' });
  const fl = $('#ver-carrinho');
  if (fl) { fl.classList.toggle('oculto', !qtdItens); fl.innerHTML = `<span>Ver venda · ${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'}</span><span class="num">${brl(totalVenda())}</span>`; }
}

/* o total "conta" até o valor novo (só visual; o valor da venda é sempre o calculado) */
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function contarTotal(alvo) {
  const el = $('#total-venda'); if (!el) return;
  const de = S.totalMostrado ?? alvo; S.totalMostrado = alvo;
  cancelAnimationFrame(contarTotal.q);
  if (semMovimento() || de === alvo) { el.textContent = brl(alvo); return; }
  const t0 = performance.now(), dur = 320;
  const passo = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = brl(de + (alvo - de) * e); if (k < 1) contarTotal.q = requestAnimationFrame(passo); };
  contarTotal.q = requestAnimationFrame(passo);
}
/* contagem dos números dos relatórios ao abrir */
function contarNumeros(raiz) {
  $$('[data-conta]', raiz).forEach((el) => {
    const alvo = Number(el.dataset.conta), moeda = el.dataset.moeda === '1';
    const fmt = (v) => (moeda ? brl(v) : Math.round(v).toLocaleString('pt-BR'));
    if (semMovimento() || !alvo) { el.textContent = fmt(alvo); return; }
    const t0 = performance.now(), dur = 650;
    const passo = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(alvo * e); if (k < 1) requestAnimationFrame(passo); };
    requestAnimationFrame(passo);
  });
}

function modalDesconto() {
  modal({
    titulo: 'Desconto',
    corpo: `<p class="suave">Subtotal: <strong>${brl(subtotal())}</strong></p>
      <div class="linha"><label class="campo"><span>Desconto em R$</span><input class="entrada" id="d-v" inputmode="decimal" value="${S.desconto ? String(S.desconto).replace('.', ',') : ''}" autofocus></label>
      <label class="campo"><span>ou em %</span><input class="entrada" id="d-p" inputmode="decimal"></label></div>`,
    botoes: [{ texto: 'Remover desconto', acao: () => { S.desconto = 0; desenharCarrinho(); } }, {
      texto: 'Aplicar', classe: 'primario', acao: (m) => {
        const p = lerNum($('#d-p', m).value); const v = lerNum($('#d-v', m).value);
        S.desconto = n2(Math.min(subtotal(), p > 0 ? subtotal() * p / 100 : (v > 0 ? v : 0)));
        desenharCarrinho();
      },
    }],
  });
}

function finalizarVenda() {
  if (!S.carrinho.length) return;
  if (S.caixa === null && S.online) { modalAbrirCaixa(() => { atualizarCaixa(); finalizarVenda(); }); return; }
  const total = totalVenda();
  let forma = 'dinheiro';
  modal({
    titulo: 'Pagamento',
    corpo: `<div style="text-align:center;margin-bottom:1rem"><span class="suave">Total a receber</span><div class="num" style="font-size:2.2rem;font-weight:800">${brl(total)}</div></div>
      <div class="formas">${Object.entries(FORMAS).map(([k, f]) => `<button type="button" class="forma ${k === forma ? 'ativo' : ''}" data-f="${k}">${ic(f.ic)}${f.n}</button>`).join('')}</div>
      <div id="pg-dinheiro">
        <label class="campo"><span>Valor recebido</span><input class="entrada" id="pg-valor" inputmode="decimal" autofocus placeholder="${brl(total)}"></label>
        <div class="linha" style="margin-bottom:.8rem">${[total, 20, 50, 100, 200].filter((v, i) => i === 0 || v > total).slice(0, 4).map((v, i) => `<button type="button" class="bt mini" data-v="${v}">${i === 0 ? 'Valor exato' : brl(v)}</button>`).join('')}</div>
        <p>Troco: <span class="troco" id="pg-troco">${brl(0)}</span></p>
      </div>
      <label class="campo"><span>Nome do cliente (opcional)</span><input class="entrada" id="pg-cliente" maxlength="80" value="${esc(S.clienteVenda || '')}"></label>`,
    botoes: [{ texto: 'Voltar' }, {
      texto: 'Confirmar venda', classe: 'verde grande', acao: async (m) => {
        const recebido = forma === 'dinheiro' ? (lerNum($('#pg-valor', m).value) || total) : total;
        if (forma === 'dinheiro' && recebido < total) { toast('O valor recebido é menor que o total.', 'erro'); return false; }
        await registrarVenda({ forma, recebido, cliente: $('#pg-cliente', m).value.trim() });
      },
    }],
    aoAbrir: (m) => {
      const atualizar = () => {
        $$('.forma', m).forEach((b) => b.classList.toggle('ativo', b.dataset.f === forma));
        $('#pg-dinheiro', m).classList.toggle('oculto', forma !== 'dinheiro');
        const v = lerNum($('#pg-valor', m).value);
        $('#pg-troco', m).textContent = brl(v > total ? v - total : 0);
      };
      $$('.forma', m).forEach((b) => b.addEventListener('click', () => { forma = b.dataset.f; atualizar(); }));
      $$('[data-v]', m).forEach((b) => b.addEventListener('click', () => { $('#pg-valor', m).value = String(b.dataset.v).replace('.', ','); atualizar(); }));
      $('#pg-valor', m).addEventListener('input', atualizar);
      m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('[data-b="1"]', m).click(); } });
    },
  });
}

async function registrarVenda({ forma, recebido, cliente }) {
  const venda = {
    uuid: uuid(), forma_pagamento: forma, valor_pago: recebido, cliente_nome: cliente, desconto: S.desconto,
    itens: S.carrinho.map((i) => ({ produto_id: i.produto_id, quantidade: i.quantidade, adicionais: i.adicionais, observacao: i.observacao })),
  };
  const copia = { itens: S.carrinho.map((i) => ({ ...i })), subtotal: subtotal(), desconto: S.desconto, total: totalVenda(), forma, recebido, cliente, quando: new Date().toISOString() };
  let numero = null;
  let offline = false;
  try {
    const r = await api('vendas', { metodo: 'POST', corpo: venda });
    numero = r.id;
  } catch (e) {
    if (e.status === 409 && e.dados?.caixa_fechado) { S.caixa = null; modalAbrirCaixa(() => { atualizarCaixa(); finalizarVenda(); }); return; }
    if (!e.offline) throw e;
    offline = true;
    const fila = filaOffline(); fila.push({ ...venda, offline: true, criado_em: copia.quando }); guardar(chaveFila(), fila);
  }
  // baixa visual do estoque (o servidor faz a baixa real)
  for (const i of S.carrinho) { const p = S.produtos.find((x) => x.id === i.produto_id); if (p?.controla_estoque) p.estoque = n3(p.estoque - i.quantidade); }
  S.carrinho = []; S.desconto = 0; S.clienteVenda = '';
  desenharCarrinho(); desenharGrade(); atualizarTopo();
  const troco = forma === 'dinheiro' ? n2(recebido - copia.total) : 0;
  somVenda();
  setTimeout(() => modal({
    titulo: offline ? 'Venda guardada (sem internet)' : 'Venda concluída',
    corpo: `<div class="concluida ${offline ? 'offline' : ''}">
      <svg class="check-anim" viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="34"/><path d="M24 39l9 9 19-20"/></svg>
      <div class="valor-venda">${brl(copia.total)}</div>
      <p class="suave" style="display:flex;align-items:center;justify-content:center;gap:.4rem">${ic(FORMAS[forma].ic, 'ic-p')} ${FORMAS[forma].n}${numero ? ` · Venda nº ${numero}` : ''}</p>
      ${troco > 0 ? `<p style="font-size:1.1rem">Troco: <span class="troco" style="font-size:1.8rem">${brl(troco)}</span></p>` : ''}
      ${offline ? '<div class="aviso" style="display:block">Ela será enviada sozinha quando a internet voltar.</div>' : ''}</div>`,
    botoes: [{ texto: `${ic('printer', 'ic-p')} Imprimir cupom`, acao: () => { imprimirNoCaixa(numero, 'cupom', () => imprimirCupom({ ...copia, numero })); return false; } }, { texto: 'Nova venda <kbd>Enter</kbd>', classe: 'primario', acao: () => { setTimeout(() => $('#busca')?.focus(), 60); } }],
    aoAbrir: (m) => { setTimeout(() => $('[data-b="1"]', m)?.focus(), 80); },
  }), 30);
}

let ctxAudio;
/* som curto ao concluir a venda (desligável em Ajustes; a escolha fica salva neste aparelho) */
const somVendaLigado = () => ler('vendai_som_venda', true) !== false;
function somVenda() {
  if (!somVendaLigado()) return;
  try {
    ctxAudio = ctxAudio || new (window.AudioContext || window.webkitAudioContext)();
    [[660, 0], [990, 0.09]].forEach(([f, t]) => {
      const o = ctxAudio.createOscillator(); const g = ctxAudio.createGain();
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctxAudio.destination);
      g.gain.setValueAtTime(0.12, ctxAudio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + t + 0.16);
      o.start(ctxAudio.currentTime + t); o.stop(ctxAudio.currentTime + t + 0.18);
    });
  } catch { /* sem áudio */ }
}

let sincronizando = false;
async function sincronizarFila() {
  if (sincronizando || !S.online || !S.usuario || S.bloqueada) return;
  let fila = filaOffline();
  if (!fila.length) return;
  sincronizando = true; atualizarTopo();
  try {
    while (fila.length) {
      try { await api('vendas', { metodo: 'POST', corpo: fila[0] }); }
      catch (e) {
        if (e.offline || e.status === 423 || e.status === 401 || e.status >= 500) break;
        console.error('Venda offline recusada', fila[0], e); toast(`Uma venda feita sem internet foi recusada: ${e.message}`, 'erro');
      }
      fila = filaOffline().slice(1); guardar(chaveFila(), fila);
    }
    if (!fila.length) { toast('Vendas feitas sem internet sincronizadas.', 'ok'); carregarCatalogo(); }
  } finally { sincronizando = false; atualizarTopo(); }
}

function imprimirCupom(v) {
  const linhas = v.itens.map((i) => `<tr><td colspan="2">${esc(i.nome)}</td></tr><tr><td>${fmtQtd(i.quantidade, i.unidade)} x ${brl(i.preco ?? i.preco_unit)}</td><td style="text-align:right">${brl(i.total ?? i.preco * i.quantidade)}</td></tr>`).join('');
  $('#cupom').innerHTML = `<div class="c"><strong>${esc(S.loja.nome)}</strong><br>${esc(S.loja.endereco || '')} ${esc(S.loja.cidade || '')}</div><hr>
    ${v.titulo ? `<div class="c"><strong>${esc(v.titulo)}</strong></div><hr>` : ''}
    <div>${v.comanda ? `${esc(v.comanda)}<br>` : ''}${v.numero ? `Venda nº ${v.numero}<br>` : ''}${new Date(v.quando).toLocaleString('pt-BR')}${v.cliente ? `<br>Cliente: ${esc(v.cliente)}` : ''}</div><hr>
    <table>${linhas}</table><hr>
    <table><tr><td>Subtotal</td><td style="text-align:right">${brl(v.subtotal)}</td></tr>
    ${v.desconto ? `<tr><td>Desconto</td><td style="text-align:right">-${brl(v.desconto)}</td></tr>` : ''}
    ${v.taxa ? `<tr><td>Entrega</td><td style="text-align:right">${brl(v.taxa)}</td></tr>` : ''}
    ${v.servico ? `<tr><td>Serviço</td><td style="text-align:right">${brl(v.servico)}</td></tr>` : ''}
    <tr><td><strong>TOTAL</strong></td><td style="text-align:right"><strong>${brl(v.total)}</strong></td></tr>
    ${v.pessoas > 1 ? `<tr><td>Por pessoa (${v.pessoas})</td><td style="text-align:right">${brl(v.total / v.pessoas)}</td></tr>` : ''}
    ${v.pagamentos ? v.pagamentos.map((p) => `<tr><td>${FORMAS[p.forma]?.n || p.forma}</td><td style="text-align:right">${brl(p.recebido ?? p.valor)}</td></tr>`).join('')
      + (v.troco ? `<tr><td>Troco</td><td style="text-align:right">${brl(v.troco)}</td></tr>` : '')
    : `<tr><td>${FORMAS[v.forma]?.n || ''}</td><td style="text-align:right">${v.forma === 'dinheiro' && v.recebido ? brl(v.recebido) : ''}</td></tr>
    ${v.forma === 'dinheiro' && v.recebido > v.total ? `<tr><td>Troco</td><td style="text-align:right">${brl(v.recebido - v.total)}</td></tr>` : ''}`}</table><hr>
    <div class="c">${v.titulo ? 'CONFIRA ANTES DE PAGAR<br>' : ''}NÃO É DOCUMENTO FISCAL<br>VendAI · vendai.takdev.com.br</div>`;
  window.print();
}

// ============================================================ MESAS E COMANDAS
const COMANDA = { id: null, novos: [], busca: '', cat: null };
const STATUS_PREPARO = { pendente: 'Na fila', preparando: 'Preparando', pronto: 'Pronto', entregue: 'Entregue' };
const minutosDesde = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const fmtTempo = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`);

async function telaMesas(tela) {
  if (COMANDA.id) { telaComanda(tela); return; }
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Mesas</h2>
      <div class="linha" style="flex:0 0 auto;gap:.5rem"><button class="bt" id="m-avulsa">+ Comanda avulsa</button></div></div>
    <p class="suave pequeno">Toque numa mesa livre para abrir, ou numa ocupada para lançar mais itens e fechar a conta.</p>
    <div id="m-grade"><p class="suave">Carregando…</p></div>`;
  $('#m-avulsa').addEventListener('click', () => modalAbrirComanda(null));
  atualizarMesas();
}

async function atualizarMesas() {
  const el = $('#m-grade'); if (!el) return;
  let d;
  try { d = await api('mesas'); } catch (e) { el.innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; return; }
  if (!$('#m-grade')) return;
  if (!d.mesas.length && !d.avulsas.length) {
    el.innerHTML = `<div class="vazio"><span class="circ">${ic('utensils')}</span>Nenhuma mesa cadastrada.${dono() ? '<br><a href="#ajustes">Criar as mesas em Ajustes</a>' : ' Peça ao dono para criar em Ajustes.'}</div>`;
    return;
  }
  const card = (m, avulsa) => {
    const ocupada = !!m.comanda_id;
    const min = ocupada ? minutosDesde(m.aberta_em) : 0;
    return `<button class="mesa ${ocupada ? 'ocupada' : ''} ${m.prontos ? 'tem-pronto' : ''}" ${ocupada ? `data-c="${m.comanda_id}"` : `data-m="${m.id}"`}>
      <span class="mesa-nome">${avulsa ? ic('receipt', 'ic-p') : ''}${esc(m.nome)}</span>
      ${ocupada ? `<span class="mesa-total">${brl(m.total || 0)}</span>
        <span class="mesa-info">${fmtTempo(min)}${m.pessoas ? ` · ${m.pessoas} ${ic('user', 'ic-p')}` : ''}</span>
        <span class="mesa-info">${m.prontos ? `<b class="pronto">${ic('circle-check', 'ic-p')} ${m.prontos} pronto${m.prontos > 1 ? 's' : ''}</b>` : m.na_cozinha ? `${ic('clock', 'ic-p')} ${m.na_cozinha} no preparo` : `${m.itens} ite${m.itens === 1 ? 'm' : 'ns'}`}</span>`
        : '<span class="mesa-info">Livre</span>'}</button>`;
  };
  const ocupadas = d.mesas.filter((m) => m.comanda_id).length + d.avulsas.length;
  el.innerHTML = `<p class="pequeno"><strong>${ocupadas}</strong> ocupada${ocupadas === 1 ? '' : 's'} · <strong>${d.mesas.length - d.mesas.filter((m) => m.comanda_id).length}</strong> livre${d.mesas.length - d.mesas.filter((m) => m.comanda_id).length === 1 ? '' : 's'}</p>
    <div class="mesas-grade">${d.mesas.map((m) => card(m)).join('')}${d.avulsas.map((m) => card(m, true)).join('')}</div>`;
  $$('[data-m]', el).forEach((b) => b.addEventListener('click', () => modalAbrirComanda(d.mesas.find((m) => m.id === Number(b.dataset.m)))));
  $$('[data-c]', el).forEach((b) => b.addEventListener('click', () => abrirComanda(Number(b.dataset.c))));
}

function modalAbrirComanda(mesa) {
  modal({
    titulo: mesa ? `Abrir ${mesa.nome}` : 'Nova comanda avulsa',
    corpo: `${mesa ? '' : '<label class="campo"><span>Nome ou número da comanda</span><input class="entrada" id="ac-nome" maxlength="40" autofocus placeholder="Ex.: Comanda 15, João, Balcão"></label>'}
      <label class="campo"><span>Quantas pessoas? (opcional)</span><input class="entrada" id="ac-pes" inputmode="numeric" ${mesa ? 'autofocus' : ''} placeholder="Ajuda a dividir a conta"></label>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Abrir', classe: 'primario', acao: async (m) => {
      try {
        const r = await api('comandas', { metodo: 'POST', corpo: { mesa_id: mesa?.id, nome: $('#ac-nome', m)?.value, pessoas: lerNum($('#ac-pes', m).value) || undefined } });
        fecharModal(); abrirComanda(r.id);
      } catch (err) { toast(err.message, 'erro'); }
      return false;
    } }],
    aoAbrir: (m) => m.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('[data-b="1"]', m).click(); }),
  });
}

function abrirComanda(id) {
  if (COMANDA.id !== id) COMANDA.novos = [];
  COMANDA.id = id;
  if (telaAtual() !== 'mesas') location.hash = 'mesas'; else renderizar();
}

async function telaComanda(tela) {
  let d;
  try { d = await api(`comandas/${COMANDA.id}`); } catch (e) { toast(e.message, 'erro'); COMANDA.id = null; renderizar(); return; }
  const c = d.comanda;
  if (c.status !== 'aberta') { toast('Essa comanda já foi fechada.'); COMANDA.id = null; renderizar(); return; }
  const ativos = d.itens.filter((i) => !i.cancelado);
  const prontos = ativos.filter((i) => i.status_preparo === 'pronto').length;
  tela.innerHTML = `<div class="cabecalho-tela"><div><button class="bt mini fantasma" id="cm-voltar">← Mesas</button>
      <h2 style="margin:.2rem 0 0">${esc(c.mesa || c.comanda)}</h2>
      <span class="suave pequeno">Aberta às ${hora(c.criado_em)} (${fmtTempo(minutosDesde(c.criado_em))})${c.pessoas ? ` · ${c.pessoas} pessoa${c.pessoas > 1 ? 's' : ''}` : ''}${c.aberta_por ? ` · ${esc(c.aberta_por)}` : ''}</span></div>
      <div class="linha" style="flex:0 0 auto;gap:.4rem;flex-wrap:wrap">
        <button class="bt mini" id="cm-pre">${ic('printer', 'ic-p')} Pré-conta</button>
        ${c.mesa_id || true ? `<button class="bt mini" id="cm-transf">${ic('refresh-cw', 'ic-p')} Trocar mesa</button>` : ''}
        ${gestao() ? '<button class="bt mini perigo" id="cm-cancelar">Cancelar comanda</button>' : ''}</div></div>
    <div class="pdv">
      <section class="pdv-produtos">
        <input class="entrada" id="cm-busca" placeholder="Buscar produto" value="${esc(COMANDA.busca)}" autocomplete="off">
        <div class="chips" id="cm-chips" style="margin:.6rem 0"></div>
        <div id="cm-grade" class="produtos-grade"></div>
      </section>
      <aside class="pdv-carrinho cartao">
        <h3 style="margin-top:0">Novos itens</h3>
        <div id="cm-novos"></div>
        <button class="bt primario grande" id="cm-enviar" style="width:100%;margin:.5rem 0 1rem">Enviar pedido</button>
        <div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Já lançados</h3>
          ${prontos ? `<button class="bt mini" id="cm-entregue">Marcar ${prontos} entregue${prontos > 1 ? 's' : ''}</button>` : ''}</div>
        <div id="cm-lancados">${ativos.length ? d.itens.map((i) => `<div class="item-comanda ${i.cancelado ? 'cancelado' : ''}">
            <div><strong>${fmtQtd(i.quantidade, i.unidade)}</strong> ${esc(i.nome)}
              ${i.adicionais.length ? `<br><span class="suave pequeno">+ ${esc(i.adicionais.map((a) => a.nome).join(', '))}</span>` : ''}
              ${i.observacao ? `<br><span class="suave pequeno">${esc(i.observacao)}</span>` : ''}
              <br><span class="pequeno ${i.status_preparo === 'pronto' ? 'pronto' : 'suave'}">${i.cancelado ? 'Cancelado' : STATUS_PREPARO[i.status_preparo] || ''} · ${hora(i.enviado_em || c.criado_em)}${i.garcom ? ` · ${esc(i.garcom)}` : ''}</span></div>
            <div class="direita"><span class="num">${brl(i.total)}</span>${i.cancelado ? '' : `<br><button class="bt mini fantasma" data-cancel="${i.id}" title="Cancelar item">✕</button>`}</div></div>`).join('')
          : '<p class="suave pequeno">Nada lançado ainda.</p>'}</div>
        <div class="totais">
          <div class="lin"><span>Consumo</span><strong>${brl(c.subtotal || 0)}</strong></div>
          ${S.loja.taxa_servico_pct ? `<div class="lin suave"><span>Serviço (${String(S.loja.taxa_servico_pct).replace('.', ',')}%)</span><span>${brl((c.subtotal || 0) * S.loja.taxa_servico_pct / 100)}</span></div>` : ''}
          <div class="lin"><strong>Total com serviço</strong><strong>${brl((c.subtotal || 0) * (1 + (S.loja.taxa_servico_pct || 0) / 100))}</strong></div></div>
        ${garcom() ? '<p class="dica">Para fechar a conta, chame o caixa.</p>' : `<button class="bt verde grande" id="cm-fechar" style="width:100%" ${ativos.length ? '' : 'disabled'}>Fechar conta</button>`}
      </aside></div>
    <button class="cm-flutuante oculto" id="cm-flut"></button>`;
  $('#cm-flut').addEventListener('click', () => $('#cm-novos').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  $('#cm-voltar').addEventListener('click', () => { if (COMANDA.novos.length && !confirm('Há itens que ainda não foram enviados. Sair mesmo assim?')) return; COMANDA.id = null; COMANDA.novos = []; renderizar(); });
  $('#cm-busca').addEventListener('input', (e) => { COMANDA.busca = e.target.value; desenharGradeComanda(); });
  desenharChipsComanda(); desenharGradeComanda(); desenharNovos();
  $('#cm-enviar').addEventListener('click', () => enviarItensComanda(c));
  $('#cm-pre').addEventListener('click', () => imprimirPreConta(c, ativos));
  $('#cm-transf')?.addEventListener('click', () => modalTransferir(c));
  $('#cm-cancelar')?.addEventListener('click', async () => {
    const motivo = prompt('Motivo do cancelamento da comanda:'); if (motivo === null) return;
    if (!(await confirmar(`Cancelar ${c.mesa || c.comanda} inteira? Os itens voltam para o estoque e nada é cobrado.`, { sim: 'Cancelar comanda', perigo: true }))) return;
    try { await api(`comandas/${c.id}/cancelar`, { metodo: 'POST', corpo: { motivo } }); toast('Comanda cancelada.', 'ok'); COMANDA.id = null; renderizar(); } catch (err) { toast(err.message, 'erro'); }
  });
  $('#cm-entregue')?.addEventListener('click', async () => { try { await api(`comandas/${c.id}/entregar`, { metodo: 'POST', corpo: {} }); renderizar(); } catch (err) { toast(err.message, 'erro'); } });
  $('#cm-fechar')?.addEventListener('click', () => modalFecharConta(c, ativos));
  $$('[data-cancel]', $('#cm-lancados')).forEach((b) => b.addEventListener('click', async () => {
    const it = d.itens.find((i) => i.id === Number(b.dataset.cancel));
    const motivo = prompt(`Cancelar "${it.nome}"? Informe o motivo:`); if (motivo === null) return;
    try { await api(`comandas/${c.id}/itens/${it.id}/cancelar`, { metodo: 'POST', corpo: { motivo } }); toast('Item cancelado.', 'ok'); renderizar(); } catch (err) { toast(err.message, 'erro'); }
  }));
}

function desenharChipsComanda() {
  const el = $('#cm-chips'); if (!el) return;
  el.innerHTML = `<button class="chip ${!COMANDA.cat ? 'ativo' : ''}" data-c="">Todos</button>` +
    S.categorias.map((c) => `<button class="chip ${COMANDA.cat === c.id ? 'ativo' : ''}" data-c="${c.id}">${c.icone || ''} ${esc(c.nome)}</button>`).join('');
  $$('.chip', el).forEach((b) => b.addEventListener('click', () => { COMANDA.cat = b.dataset.c ? Number(b.dataset.c) : null; desenharChipsComanda(); desenharGradeComanda(); }));
}

function desenharGradeComanda() {
  const el = $('#cm-grade'); if (!el) return;
  const t = COMANDA.busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lista = S.produtos.filter((p) => (!COMANDA.cat || p.categoria_id === COMANDA.cat)
    && (!t || p.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(t) || (p.codigo_barras || '').includes(t)));
  el.innerHTML = lista.length ? lista.slice(0, 300).map((p) => `<button class="produto-bloco" data-id="${p.id}">${imgProduto(p)}
      <div class="info"><span class="nome">${esc(p.nome)}</span>${p.setor ? `<span class="estq">${esc(nomeSetor(p.setor))}</span>` : ''}
      <span class="preco">${brl(p.preco)}</span></div></button>`).join('')
    : `<div class="vazio" style="grid-column:1/-1"><span class="circ">${ic('search')}</span>Nenhum produto encontrado.</div>`;
  $$('.produto-bloco', el).forEach((b) => b.addEventListener('click', () => {
    const p = S.produtos.find((x) => x.id === Number(b.dataset.id));
    if (fracionada(p.unidade) || p.adicionais?.length) { modalItem(p, null, (dados) => { COMANDA.novos.push({ chave: uuid(), ...dados }); desenharNovos(); }); return; }
    const ex = COMANDA.novos.find((i) => i.produto_id === p.id && !i.adicionais.length && !i.observacao);
    if (ex) ex.quantidade += 1;
    else COMANDA.novos.push({ chave: uuid(), produto_id: p.id, nome: p.nome, unidade: p.unidade, preco: p.preco, quantidade: 1, adicionais: [], observacao: '' });
    desenharNovos();
  }));
}

function desenharNovos() {
  const el = $('#cm-novos'); if (!el) return;
  $('#cm-enviar').disabled = !COMANDA.novos.length;
  const fl = $('#cm-flut');
  if (fl) {
    const qtd = COMANDA.novos.length;
    fl.classList.toggle('oculto', !qtd);
    fl.innerHTML = `${ic('receipt', 'ic-p')} ${qtd} ite${qtd === 1 ? 'm' : 'ns'} · ${brl(COMANDA.novos.reduce((s, i) => s + i.preco * i.quantidade, 0))} <strong>Ver e enviar ↓</strong>`;
  }
  if (!COMANDA.novos.length) { el.innerHTML = '<p class="suave pequeno">Toque nos produtos para montar o pedido.</p>'; return; }
  const total = COMANDA.novos.reduce((s, i) => s + i.preco * i.quantidade, 0);
  el.innerHTML = COMANDA.novos.map((i) => {
    const p = S.produtos.find((x) => x.id === i.produto_id);
    return `<div class="item-comanda novo"><div><strong>${esc(i.nome)}</strong>
      ${i.adicionais.length ? `<br><span class="suave pequeno">+ ${esc(i.adicionais.map((a) => p?.adicionais?.[a]?.nome).filter(Boolean).join(', '))}</span>` : ''}
      ${i.observacao ? `<br><span class="suave pequeno">${esc(i.observacao)}</span>` : ''}
      <br><button class="bt mini fantasma" data-obs="${i.chave}">${ic('notebook-pen', 'ic-p')} Observação</button></div>
      <div class="direita"><div class="qtd-ctrl"><button class="bt mini" data-menos="${i.chave}">−</button><span>${fmtQtd(i.quantidade, i.unidade)}</span><button class="bt mini" data-mais="${i.chave}">+</button></div>
      <span class="num">${brl(i.preco * i.quantidade)}</span></div></div>`;
  }).join('') + `<div class="lin" style="display:flex;justify-content:space-between;margin-top:.4rem"><span>A enviar</span><strong>${brl(total)}</strong></div>`;
  const achar = (k) => COMANDA.novos.find((i) => i.chave === k);
  $$('[data-mais]', el).forEach((b) => b.addEventListener('click', () => { const i = achar(b.dataset.mais); i.quantidade = fracionada(i.unidade) ? n3(i.quantidade + 0.1) : i.quantidade + 1; desenharNovos(); }));
  $$('[data-menos]', el).forEach((b) => b.addEventListener('click', () => {
    const i = achar(b.dataset.menos); const passo = fracionada(i.unidade) ? 0.1 : 1;
    if (i.quantidade - passo <= 0.0001) COMANDA.novos = COMANDA.novos.filter((x) => x !== i); else i.quantidade = n3(i.quantidade - passo);
    desenharNovos();
  }));
  $$('[data-obs]', el).forEach((b) => b.addEventListener('click', () => {
    const i = achar(b.dataset.obs); const o = prompt('Observação para a cozinha (ex.: sem cebola, ponto da carne):', i.observacao || '');
    if (o !== null) { i.observacao = o.trim().slice(0, 140); desenharNovos(); }
  }));
}

async function enviarItensComanda(c) {
  if (!COMANDA.novos.length) return;
  const b = $('#cm-enviar'); b.disabled = true; b.textContent = 'Enviando…';
  const itens = COMANDA.novos.map((i) => ({ produto_id: i.produto_id, quantidade: i.quantidade, adicionais: i.adicionais, observacao: i.observacao }));
  try {
    const r = await api(`comandas/${c.id}/itens`, { metodo: 'POST', corpo: { itens } });
    const enviados = COMANDA.novos;
    COMANDA.novos = [];
    toast(r.cozinha ? `Pedido enviado. ${r.cozinha} item(ns) foram para o preparo${r.impressos ? ' e para a impressora' : ''}.` : 'Itens lançados.', 'ok');
    if (r.cozinha && !r.impressos && ler('vendai_imprime_producao', false)) imprimirProducao(c, enviados.filter((i) => S.produtos.find((p) => p.id === i.produto_id)?.setor));
    renderizar();
  } catch (err) { toast(err.message, 'erro'); b.disabled = false; b.textContent = 'Enviar pedido'; }
}

function imprimirProducao(c, itens) {
  if (!itens.length) return;
  $('#cupom').innerHTML = `<div class="c"><strong style="font-size:1.3em">${esc(c.mesa || c.comanda)}</strong><br>${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${esc(S.usuario.nome.split(' ')[0])}</div><hr>
    ${itens.map((i) => { const p = S.produtos.find((x) => x.id === i.produto_id); return `<div style="font-size:1.15em;margin:.3em 0"><strong>${fmtQtd(i.quantidade, i.unidade)} ${esc(i.nome)}</strong>
      ${i.adicionais.length ? `<br>+ ${esc(i.adicionais.map((a) => p?.adicionais?.[a]?.nome).filter(Boolean).join(', '))}` : ''}${i.observacao ? `<br>** ${esc(i.observacao)} **` : ''}</div>`; }).join('')}<hr>
    <div class="c">VIA DE PRODUÇÃO</div>`;
  window.print();
}

function imprimirPreConta(c, ativos) {
  const subtotal = c.subtotal || 0;
  const servico = Math.round(subtotal * (S.loja.taxa_servico_pct || 0)) / 100;
  imprimirNoCaixa(c.id, 'conta', () => imprimirCupom({ titulo: 'PRÉ-CONTA', comanda: c.mesa || c.comanda, quando: new Date().toISOString(), subtotal, servico, total: subtotal + servico,
    pessoas: c.pessoas, pagamentos: [], itens: ativos.map((i) => ({ ...i, preco: i.preco_unit })) }));
}

async function modalTransferir(c) {
  const { mesas } = await api('mesas');
  const livres = mesas.filter((m) => !m.comanda_id);
  if (!livres.length) { toast('Não há mesa livre para trocar.', 'erro'); return; }
  modal({
    titulo: `Trocar ${c.mesa || c.comanda} de mesa`,
    corpo: `<p class="suave">Escolha a mesa de destino:</p><div class="mesas-grade">${livres.map((m) => `<button class="mesa" data-m="${m.id}"><span class="mesa-nome">${esc(m.nome)}</span></button>`).join('')}</div>`,
    botoes: [{ texto: 'Cancelar' }],
    aoAbrir: (m) => $$('[data-m]', m).forEach((b) => b.addEventListener('click', async () => {
      try { await api(`comandas/${c.id}/transferir`, { metodo: 'POST', corpo: { mesa_id: Number(b.dataset.m) } }); fecharModal(); toast('Mesa trocada.', 'ok'); renderizar(); }
      catch (err) { toast(err.message, 'erro'); }
    })),
  });
}

function modalFecharConta(c, ativos) {
  const subtotal = n2(c.subtotal || 0);
  const pct = S.loja.taxa_servico_pct || 0;
  let pags = [{ forma: 'pix', valor: '' }];
  const calc = (m) => {
    const servico = $('#fc-serv', m)?.checked ? n2(subtotal * pct / 100) : 0;
    const desconto = Math.min(lerNum($('#fc-desc', m).value) || 0, subtotal);
    const total = n2(subtotal - desconto + servico);
    const pago = n2(pags.reduce((s, p) => s + (lerNum(p.valor) || 0), 0));
    return { servico, desconto, total, pago, falta: n2(total - pago) };
  };
  const desenhar = (m) => {
    const r = calc(m);
    $('#fc-pags', m).innerHTML = pags.map((p, i) => `<div class="linha" style="align-items:center;margin-bottom:.4rem">
      <select class="entrada" data-f="${i}">${Object.entries(FORMAS).map(([k, f]) => `<option value="${k}" ${p.forma === k ? 'selected' : ''}>${f.n}</option>`).join('')}</select>
      <input class="entrada" data-v="${i}" inputmode="decimal" placeholder="${brl(Math.max(r.falta, 0))}" value="${esc(p.valor)}">
      ${pags.length > 1 ? `<button type="button" class="bt mini fantasma" data-x="${i}" style="flex:0 0 auto">✕</button>` : ''}</div>`).join('');
    $$('[data-f]', m).forEach((s) => s.addEventListener('change', () => { pags[Number(s.dataset.f)].forma = s.value; }));
    $$('[data-v]', m).forEach((s) => s.addEventListener('input', () => { pags[Number(s.dataset.v)].valor = s.value; resumo(m); }));
    $$('[data-x]', m).forEach((s) => s.addEventListener('click', () => { pags.splice(Number(s.dataset.x), 1); desenhar(m); }));
    resumo(m);
  };
  const resumo = (m) => {
    const r = calc(m);
    const pes = Math.max(1, Math.round(lerNum($('#fc-pes', m).value) || 1));
    $('#fc-res', m).innerHTML = `${r.servico ? `<div class="lin"><span>Serviço</span><span>${brl(r.servico)}</span></div>` : ''}
      ${r.desconto ? `<div class="lin"><span>Desconto</span><span>− ${brl(r.desconto)}</span></div>` : ''}
      <div class="lin"><strong>Total</strong><strong style="font-size:1.3em">${brl(r.total)}</strong></div>
      ${pes > 1 ? `<div class="lin"><span>Dividido por ${pes}</span><strong>${brl(r.total / pes)} cada</strong></div>` : ''}
      <div class="lin"><span>${r.falta > 0.004 ? 'Falta receber' : r.falta < -0.004 ? 'Troco' : 'Pago'}</span><strong class="${r.falta > 0.004 ? 'erro-txt' : ''}">${brl(Math.abs(r.falta))}</strong></div>`;
  };
  modal({
    titulo: `Fechar ${c.mesa || c.comanda}`, largo: true,
    corpo: `<div class="totais" style="margin-top:0"><div class="lin"><span>Consumo (${ativos.length} ite${ativos.length === 1 ? 'm' : 'ns'})</span><strong>${brl(subtotal)}</strong></div></div>
      ${pct ? `<label class="check"><input type="checkbox" id="fc-serv" checked> Cobrar taxa de serviço (${String(pct).replace('.', ',')}% = ${brl(subtotal * pct / 100)})</label>` : ''}
      <div class="linha"><label class="campo"><span>Desconto (R$)</span><input class="entrada" id="fc-desc" inputmode="decimal" placeholder="0,00"></label>
        <label class="campo"><span>Dividir por quantas pessoas?</span><input class="entrada" id="fc-pes" inputmode="numeric" value="${c.pessoas || 1}"></label></div>
      <h3>Pagamento</h3><div id="fc-pags"></div>
      <div class="linha" style="gap:.4rem;flex-wrap:wrap"><button type="button" class="bt mini" id="fc-add">+ Outra forma</button>
        <button type="button" class="bt mini" id="fc-div">Dividir igual entre as formas</button></div>
      <div class="totais" id="fc-res"></div>
      <label class="campo"><span>Nome do cliente (opcional)</span><input class="entrada" id="fc-cli" maxlength="80"></label>
      <label class="check"><input type="checkbox" id="fc-imp" ${ler('vendai_imprime_fechamento', false) ? 'checked' : ''}> Imprimir cupom</label>`,
    botoes: [{ texto: 'Voltar' }, { texto: 'Receber e fechar', classe: 'verde', acao: async (m) => {
      const r = calc(m);
      // forma única sem valor digitado = paga o total
      const lista = pags.map((p) => ({ forma: p.forma, valor: lerNum(p.valor) || 0 }));
      if (lista.length === 1 && !lista[0].valor) lista[0].valor = r.total;
      const pago = n2(lista.reduce((s, p) => s + p.valor, 0));
      if (pago < r.total - 0.004) { toast(`Falta receber ${brl(r.total - pago)}.`, 'erro'); return false; }
      const imp = $('#fc-imp', m).checked; guardar('vendai_imprime_fechamento', imp);
      try {
        const res = await api(`comandas/${c.id}/fechar`, { metodo: 'POST', corpo: {
          pagamentos: lista, desconto: r.desconto, cobrar_servico: !!$('#fc-serv', m)?.checked, cliente_nome: $('#fc-cli', m).value } });
        fecharModal();
        if (imp) imprimirNoCaixa(c.id, 'cupom', () => imprimirCupom({ numero: c.id, comanda: c.mesa || c.comanda, quando: new Date().toISOString(), cliente: $('#fc-cli', m).value, subtotal, desconto: r.desconto,
          servico: res.taxa_servico, total: res.total, pagamentos: lista.map((p) => ({ forma: p.forma, recebido: p.valor })), troco: res.troco,
          itens: ativos.map((i) => ({ ...i, preco: i.preco_unit })) }));
        toast(res.troco ? `Conta fechada. Troco: ${brl(res.troco)}` : 'Conta fechada.', 'ok');
        COMANDA.id = null; COMANDA.novos = []; renderizar();
      } catch (err) {
        if (err.dados?.caixa_fechado) { fecharModal(); modalAbrirCaixa(() => modalFecharConta(c, ativos)); return false; }
        toast(err.message, 'erro');
      }
      return false;
    } }],
    aoAbrir: (m) => {
      desenhar(m);
      m.addEventListener('input', (e) => { if (['fc-desc', 'fc-pes'].includes(e.target.id)) resumo(m); });
      $('#fc-serv', m)?.addEventListener('change', () => desenhar(m));
      $('#fc-add', m).addEventListener('click', () => {
        const r = calc(m); pags.push({ forma: 'dinheiro', valor: r.falta > 0 ? String(r.falta).replace('.', ',') : '' }); desenhar(m);
      });
      $('#fc-div', m).addEventListener('click', () => {
        const r = calc(m); const n = pags.length; const parte = Math.floor((r.total / n) * 100) / 100;
        pags = pags.map((p, i) => ({ ...p, valor: String(i === n - 1 ? n2(r.total - parte * (n - 1)) : parte).replace('.', ',') }));
        desenhar(m);
      });
    },
  });
}

// ============================================================ COZINHA (KDS)
const KDS = { setor: ler('vendai_kds_setor', ''), timer: null, vistos: null };
function pararCozinha() { if (KDS.timer) { clearInterval(KDS.timer); KDS.timer = null; } KDS.vistos = null; }

async function telaCozinha(tela) {
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Cozinha</h2>
      <div class="linha" style="flex:0 0 auto;gap:.4rem;align-items:center">
        <div class="chips" style="margin:0">${[['', 'Tudo'], ...setoresLoja().map((x) => [x.id, x.nome])].map(([k, n]) => `<button class="chip ${KDS.setor === k ? 'ativo' : ''}" data-s="${k}">${n}</button>`).join('')}</div>
        <button class="bt mini" id="kds-tela" title="Tela cheia">${ic('layout-grid', 'ic-p')} Tela cheia</button></div></div>
    <p class="suave pequeno">Toque no item para mudar: na fila → preparando → pronto. Atualiza sozinho a cada 8 segundos, com aviso sonoro quando chega pedido.
      <label class="check" style="display:inline-flex;margin:0 0 0 .6rem"><input type="checkbox" id="kds-imp" ${ler('vendai_imprime_producao', false) ? 'checked' : ''}> Imprimir pelo navegador ao enviar (só se não houver impressora térmica configurada)</label></p>
    <div id="kds" class="kds"><p class="suave">Carregando…</p></div>`;
  $$('[data-s]', tela).forEach((b) => b.addEventListener('click', () => { KDS.setor = b.dataset.s; guardar('vendai_kds_setor', KDS.setor); KDS.vistos = null; telaCozinha(tela); }));
  $('#kds-imp').addEventListener('change', (e) => guardar('vendai_imprime_producao', e.target.checked));
  $('#kds-tela').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); });
  pararCozinha();
  await atualizarCozinha();
  KDS.timer = setInterval(() => { if (!S.bloqueada && telaAtual() === 'cozinha') atualizarCozinha(); }, 8000);
}

async function atualizarCozinha() {
  const el = $('#kds'); if (!el) return;
  let d;
  try { d = await api('cozinha' + (KDS.setor ? `?setor=${KDS.setor}` : '')); } catch (e) { el.innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; return; }
  if (!$('#kds')) return;
  const ids = new Set(d.itens.map((i) => i.id));
  if (KDS.vistos && [...ids].some((id) => !KDS.vistos.has(id))) { bip(); toast('Novo pedido na cozinha!', 'ok'); }
  KDS.vistos = ids;
  if (!d.itens.length) { el.innerHTML = `<div class="vazio"><span class="circ">${ic('circle-check')}</span>Nenhum pedido em preparo.</div>`; return; }
  const grupos = new Map();
  d.itens.forEach((i) => {
    const k = `${i.venda_id}|${i.enviado_em.slice(0, 16)}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(i);
  });
  el.innerHTML = [...grupos.values()].map((itens) => {
    const a = itens[0];
    const min = minutosDesde(a.enviado_em);
    const titulo = a.origem === 'mesa' ? (a.mesa || a.comanda) : a.origem === 'online' ? `Online #${a.venda_id}${a.cliente_nome ? ` · ${a.cliente_nome}` : ''}` : `Balcão #${a.venda_id}${a.cliente_nome ? ` · ${a.cliente_nome}` : ''}`;
    return `<div class="kds-card ${min >= 20 ? 'atrasado' : min >= 10 ? 'atencao' : ''}">
      <div class="kds-topo"><strong>${esc(titulo)}</strong><span>${fmtTempo(min)}</span></div>
      <div class="suave pequeno">${hora(a.enviado_em)}${a.garcom ? ` · ${esc(a.garcom)}` : ''}${a.origem === 'online' ? ` · ${a.entrega ? 'Entrega' : 'Retirada'}` : ''}</div>
      ${itens.map((i) => `<button class="kds-item ${i.status_preparo}" data-i="${i.id}" data-st="${i.status_preparo}">
        <span class="kds-q">${Number(i.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${i.unidade === 'un' || i.unidade === 'porcao' ? 'x' : ` ${SIGLA[i.unidade] || i.unidade}`}</span>
        <span class="kds-n">${esc(i.nome)}${KDS.setor ? '' : ` <span class="suave pequeno">· ${esc(nomeSetor(i.setor).toLowerCase())}</span>`}
          ${i.adicionais.length ? `<br><small>+ ${esc(i.adicionais.map((x) => x.nome).join(', '))}</small>` : ''}
          ${i.observacao ? `<br><small class="kds-obs">${esc(i.observacao)}</small>` : ''}</span>
        <span class="kds-st">${i.status_preparo === 'preparando' ? 'preparando' : 'na fila'}</span></button>`).join('')}
      <button class="bt verde" data-pronto="${a.venda_id}" style="width:100%;margin-top:.5rem">${ic('check', 'ic-p')} Tudo pronto</button></div>`;
  }).join('');
  $$('[data-i]', el).forEach((b) => b.addEventListener('click', async () => {
    const prox = b.dataset.st === 'pendente' ? 'preparando' : 'pronto';
    b.disabled = true;
    try { await api(`cozinha/itens/${b.dataset.i}`, { metodo: 'POST', corpo: { status: prox } }); atualizarCozinha(); } catch (err) { toast(err.message, 'erro'); b.disabled = false; }
  }));
  $$('[data-pronto]', el).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await api(`cozinha/vendas/${b.dataset.pronto}/pronto`, { metodo: 'POST', corpo: { setor: KDS.setor || undefined } }); atualizarCozinha(); } catch (err) { toast(err.message, 'erro'); b.disabled = false; }
  }));
}

// ============================================================ CAIXA
function modalAbrirCaixa(depois) {
  modal({
    titulo: 'Abrir caixa',
    corpo: `<label class="campo"><span>Troco inicial em dinheiro (fundo de caixa)</span><input class="entrada" id="cx-v" inputmode="decimal" placeholder="0,00" autofocus></label>`,
    botoes: [{ texto: 'Cancelar' }, {
      texto: 'Abrir caixa', classe: 'primario', acao: async (m) => {
        await api('caixa/abrir', { metodo: 'POST', corpo: { valor_inicial: lerNum($('#cx-v', m).value) || 0 } });
        S.caixa = { aberto: true }; toast('Caixa aberto!', 'ok');
        if (depois) setTimeout(depois, 50);
      },
    }],
    aoAbrir: (m) => $('#cx-v', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('[data-b="1"]', m).click(); }),
  });
}

async function telaCaixa(tela) {
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Caixa</h2></div><div id="cx">${esqueleto()}</div>`;
  let d;
  try { d = await api('caixa'); } catch (e) { $('#cx').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; return; }
  S.caixa = d.caixa;
  const cx = $('#cx');
  if (!d.caixa) {
    cx.innerHTML = `<div class="cartao" style="max-width:480px"><h3>${ic('wallet')} Caixa fechado</h3><p class="suave">Abra o caixa no início do turno informando o dinheiro que já está na gaveta.</p>
      <button class="bt primario grande" id="abrir">Abrir caixa</button></div>`;
    $('#abrir').addEventListener('click', () => modalAbrirCaixa(() => telaCaixa(tela)));
  } else {
    const r = d.resumo; const c = d.caixa;
    cx.innerHTML = `
      <div class="grade k4">
        <div class="cartao kpi"><div class="rotulo"><span class="bolha">${ic('clock', 'ic-p')}</span>Aberto</div><div class="valor" style="font-size:1.1rem">${dataHora(c.aberto_em)}</div><div class="suave pequeno">por ${esc(c.aberto_por || '')}</div></div>
        <div class="cartao kpi"><div class="rotulo"><span class="bolha">${ic('receipt', 'ic-p')}</span>Vendas</div><div class="valor">${r.vendas}</div></div>
        <div class="cartao kpi"><div class="rotulo"><span class="bolha">${ic('trending-up', 'ic-p')}</span>Total vendido</div><div class="valor">${brl(r.total_vendas)}</div></div>
        <div class="cartao kpi"><div class="rotulo"><span class="bolha">${ic('banknote', 'ic-p')}</span>Dinheiro na gaveta</div><div class="valor">${brl(r.esperado_dinheiro)}</div><div class="suave pequeno">estimado</div></div>
      </div>
      <div class="grade" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:1rem">
        <div class="cartao"><h3>Por forma de pagamento</h3>
          <table class="tabela">${Object.entries(FORMAS).map(([k, f]) => `<tr><td>${ic(f.ic, 'ic-p')}${f.n}</td><td class="suave">${r.por_forma[k]?.vendas || 0} vendas</td><td class="direita num"><strong>${brl(r.por_forma[k]?.total || 0)}</strong></td></tr>`).join('')}</table></div>
        <div class="cartao"><h3>Dinheiro</h3>
          <table class="tabela"><tr><td>Fundo de caixa</td><td class="direita num">${brl(c.valor_inicial)}</td></tr>
          <tr><td>Vendas em dinheiro</td><td class="direita num">${brl(r.por_forma.dinheiro?.total || 0)}</td></tr>
          <tr><td>Suprimentos</td><td class="direita num">+ ${brl(r.suprimentos)}</td></tr>
          <tr><td>Sangrias</td><td class="direita num">− ${brl(r.sangrias)}</td></tr>
          <tr><td><strong>Esperado na gaveta</strong></td><td class="direita num"><strong>${brl(r.esperado_dinheiro)}</strong></td></tr></table>
          ${d.movimentos.length ? `<p class="pequeno suave" style="margin-top:.6rem">${d.movimentos.map((mv) => `${hora(mv.criado_em)} · ${mv.tipo} ${brl(mv.valor)}${mv.motivo ? ' (' + esc(mv.motivo) + ')' : ''}`).join('<br>')}</p>` : ''}</div>
      </div>
      <div class="linha" style="margin-top:1rem;max-width:640px">
        <button class="bt" id="sangria">${ic('circle-minus')} Sangria</button><button class="bt" id="suprimento">${ic('circle-plus')} Suprimento</button><button class="bt escuro" id="fechar">Fechar caixa</button>
      </div>`;
    const mov = (tipo) => modal({
      titulo: tipo === 'sangria' ? 'Sangria (retirada de dinheiro)' : 'Suprimento (entrada de dinheiro)',
      corpo: `<label class="campo"><span>Valor</span><input class="entrada" id="mv-v" inputmode="decimal" autofocus></label>
        <label class="campo"><span>Motivo</span><input class="entrada" id="mv-m" maxlength="120" placeholder="${tipo === 'sangria' ? 'Ex.: depósito, pagamento de fornecedor' : 'Ex.: troco extra'}"></label>`,
      botoes: [{ texto: 'Cancelar' }, { texto: 'Registrar', classe: 'primario', acao: async (m) => {
        await api('caixa/movimento', { metodo: 'POST', corpo: { tipo, valor: lerNum($('#mv-v', m).value), motivo: $('#mv-m', m).value } });
        toast('Registrado.', 'ok'); telaCaixa(tela);
      } }],
    });
    $('#sangria').addEventListener('click', () => mov('sangria'));
    $('#suprimento').addEventListener('click', () => mov('suprimento'));
    $('#fechar').addEventListener('click', () => modal({
      titulo: 'Fechar caixa',
      corpo: `<p>Conte o dinheiro da gaveta e informe o valor. O sistema esperava <strong>${brl(r.esperado_dinheiro)}</strong>.</p>
        <label class="campo"><span>Dinheiro contado</span><input class="entrada" id="fc-v" inputmode="decimal" autofocus></label>
        <p id="fc-dif" class="pequeno"></p>
        <label class="campo"><span>Observação</span><input class="entrada" id="fc-o" maxlength="200"></label>`,
      botoes: [{ texto: 'Cancelar' }, { texto: 'Fechar caixa', classe: 'escuro', acao: async (m) => {
        const v = lerNum($('#fc-v', m).value);
        if (!(v >= 0)) { toast('Informe o valor contado.', 'erro'); return false; }
        const res = await api('caixa/fechar', { metodo: 'POST', corpo: { valor_informado: v, observacao: $('#fc-o', m).value } });
        S.caixa = null;
        toast(res.diferenca === 0 ? 'Caixa fechado. Bateu certinho!' : `Caixa fechado. Diferença de ${brl(res.diferenca)}.`, res.diferenca === 0 ? 'ok' : '');
        telaCaixa(tela);
      } }],
      aoAbrir: (m) => $('#fc-v', m).addEventListener('input', () => {
        const v = lerNum($('#fc-v', m).value); const dif = n2(v - r.esperado_dinheiro);
        $('#fc-dif', m).innerHTML = Number.isFinite(v) ? (dif === 0 ? `<span style="color:var(--verde-texto)">${ic('circle-check', 'ic-p')} Bateu certinho</span>` : `<span style="color:${dif > 0 ? 'var(--azul)' : 'var(--vermelho)'}">${dif > 0 ? 'Sobrando' : 'Faltando'} ${brl(Math.abs(dif))}</span>`) : '';
      }),
    }));
  }
  // vendas de hoje + caixas anteriores
  const bloco = document.createElement('div');
  bloco.innerHTML = `<div class="cartao" style="margin-top:1rem"><h3>Vendas de hoje</h3><div class="rolagem-x" id="vendas-hoje">${esqueleto()}</div></div>
    ${d.anteriores.length ? `<div class="cartao"><h3>Caixas anteriores</h3><div class="rolagem-x"><table class="tabela"><tr><th>Abertura</th><th>Fechamento</th><th class="direita">Esperado</th><th class="direita">Contado</th><th class="direita">Diferença</th></tr>
      ${d.anteriores.map((a) => { const dif = n2((a.valor_informado ?? 0) - (a.valor_esperado ?? 0)); return `<tr><td>${dataHora(a.aberto_em)}<br><span class="suave pequeno">${esc(a.aberto_por || '')}</span></td><td>${dataHora(a.fechado_em)}<br><span class="suave pequeno">${esc(a.fechado_por_nome || '')}</span></td><td class="direita num">${brl(a.valor_esperado)}</td><td class="direita num">${brl(a.valor_informado)}</td><td class="direita num" style="color:${dif === 0 ? 'inherit' : dif > 0 ? 'var(--azul)' : 'var(--vermelho)'}">${brl(dif)}</td></tr>`; }).join('')}</table></div></div>` : ''}`;
  cx.appendChild(bloco);
  try {
    const v = await api('vendas?periodo=hoje');
    $('#vendas-hoje').innerHTML = v.vendas.length ? `<table class="tabela"><tr><th>Nº</th><th>Hora</th><th>Origem</th><th>Pagamento</th><th class="direita">Total</th><th></th></tr>
      ${v.vendas.map((x) => `<tr><td>${x.id}</td><td>${hora(x.criado_em)}</td><td>${origemRotulo(x.origem)}${x.comanda ? ` <span class="suave pequeno">${esc(x.comanda)}</span>` : ''}${x.offline ? ' <span class="etiqueta amarelo">offline</span>' : ''}</td>
        <td>${FORMAS[x.forma_pagamento]?.n || (x.forma_pagamento === 'misto' ? 'Várias formas' : '—')}</td><td class="direita num">${x.status === 'cancelada' ? `<s>${brl(x.total)}</s> <span class="etiqueta vermelho">cancelada</span>` : brl(x.total)}</td>
        <td class="direita"><button class="bt mini" data-v="${x.id}">Ver</button></td></tr>`).join('')}</table>` : `<div class="vazio-mini"><span class="circ">${ic('receipt')}</span>Nenhuma venda hoje ainda.</div>`;
    $$('[data-v]', $('#vendas-hoje')).forEach((b) => b.addEventListener('click', () => verVenda(Number(b.dataset.v), () => telaCaixa(tela))));
  } catch (e) { $('#vendas-hoje').innerHTML = `<p class="suave">${esc(e.message)}</p>`; }
}

async function verVenda(id, depois) {
  const { venda: v, itens, pagamentos = [] } = await api(`vendas/${id}`);
  const botoes = [{ texto: `${ic('printer', 'ic-p')} Reimprimir`, acao: () => {
    imprimirNoCaixa(v.id, 'cupom', () => imprimirCupom({ numero: v.id, quando: v.concluido_em || v.criado_em, cliente: v.cliente_nome, comanda: v.comanda, subtotal: v.subtotal, desconto: v.desconto, taxa: v.taxa_entrega, servico: v.taxa_servico, total: v.total, forma: v.forma_pagamento, recebido: v.valor_pago, pagamentos: pagamentos.length > 1 ? pagamentos : null, troco: v.troco, itens: itens.filter((i) => !i.cancelado).map((i) => ({ ...i, preco: i.preco_unit })) }));
    return false;
  } }];
  if (gestao() && v.status !== 'cancelada') {
    botoes.push({ texto: 'Cancelar venda', classe: 'perigo', acao: async () => {
      const motivo = prompt('Motivo do cancelamento:') ?? '';
      if (!(await confirmar(`Cancelar a venda nº ${v.id} de ${brl(v.total)}? O estoque será devolvido.`, { sim: 'Cancelar venda', perigo: true }))) return;
      await api(`vendas/${v.id}/cancelar`, { metodo: 'POST', corpo: { motivo } });
      toast('Venda cancelada.', 'ok'); if (depois) depois();
    } });
  }
  modal({
    titulo: `Venda nº ${v.id}`,
    corpo: `<p class="suave">${dataHora(v.criado_em)} · ${esc(v.usuario || '')} · ${ORIGENS[v.origem] || 'Balcão'}${v.comanda ? ` · ${esc(v.comanda)}` : ''} ${v.status === 'cancelada' ? '<span class="etiqueta vermelho">cancelada</span>' : ''}</p>
      ${v.cliente_nome ? `<p>Cliente: <strong>${esc(v.cliente_nome)}</strong></p>` : ''}
      <table class="tabela">${itens.map((i) => `<tr style="${i.cancelado ? 'text-decoration:line-through;opacity:.55' : ''}"><td>${esc(i.nome)}${i.adicionais.length ? `<br><span class="suave pequeno">${esc(i.adicionais.map((a) => a.nome).join(', '))}</span>` : ''}</td><td class="num">${fmtQtd(i.quantidade, i.unidade)}</td><td class="direita num">${brl(i.total)}</td></tr>`).join('')}</table>
      <div class="totais">${v.desconto ? `<div class="lin"><span>Desconto</span><span>− ${brl(v.desconto)}</span></div>` : ''}
        ${v.taxa_servico ? `<div class="lin"><span>Taxa de serviço</span><span>${brl(v.taxa_servico)}</span></div>` : ''}
        <div class="lin"><strong>Total</strong><strong>${brl(v.total)}</strong></div>
        ${pagamentos.length > 1 ? pagamentos.map((p) => `<div class="lin"><span>${FORMAS[p.forma]?.n || p.forma}</span><span>${brl(p.valor)}</span></div>`).join('') : ''}
        <div class="lin"><span>${pagamentos.length > 1 ? '' : FORMAS[v.forma_pagamento]?.n || ''}</span><span>${v.troco ? 'Troco ' + brl(v.troco) : ''}</span></div></div>
      ${v.observacao ? `<p class="pequeno suave">${esc(v.observacao)}</p>` : ''}`,
    botoes,
  });
}

// ============================================================ PEDIDOS ONLINE
function bip() {
  try {
    ctxAudio = ctxAudio || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((t) => {
      const o = ctxAudio.createOscillator(); const g = ctxAudio.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctxAudio.destination);
      g.gain.setValueAtTime(0.2, ctxAudio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + t + 0.2);
      o.start(ctxAudio.currentTime + t); o.stop(ctxAudio.currentTime + t + 0.22);
    });
  } catch { /* sem áudio */ }
}

async function verificarPedidos() {
  if (!S.online || !S.usuario || S.bloqueada) return;
  try {
    const d = await api('pedidos');
    const novos = d.pedidos.filter((p) => p.status === 'novo');
    const maior = novos.reduce((m, p) => Math.max(m, p.id), 0);
    if (maior > S.ultimoPedidoVisto && S.ultimoPedidoVisto !== 0) { bip(); toast(`Novo pedido online #${maior}!`, 'ok'); }
    S.ultimoPedidoVisto = Math.max(S.ultimoPedidoVisto, maior, 1);
    S.pedidosNovos = novos.length;
    const b = $('#bolinha');
    if (b) { b.textContent = novos.length; b.classList.toggle('oculto', !novos.length); }
    if (telaAtual() === 'pedidos' && !$('#modal')) desenharPedidos(d.pedidos);
  } catch { /* tenta de novo depois */ }
}

let verTodosPedidos = false;
async function telaPedidos(tela) {
  const link = `${location.origin}/${S.loja.slug}`;
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Pedidos online</h2>
      <label class="check" style="margin:0"><input type="checkbox" id="todos" ${verTodosPedidos ? 'checked' : ''}> Mostrar concluídos e cancelados</label></div>
    ${!S.loja.aceita_pedidos ? '<div class="aviso">A loja online está com os pedidos desligados. Ligue em Ajustes.</div>' : ''}
    <p class="suave pequeno">Sua loja: <a href="${esc(link)}" target="_blank">${esc(link)}</a> · a lista atualiza sozinha a cada 20 segundos.</p>
    <div id="lista-pedidos">${esqueleto()}</div>`;
  $('#todos').addEventListener('change', (e) => { verTodosPedidos = e.target.checked; carregarPedidos(); });
  carregarPedidos();
}
async function carregarPedidos() {
  try { const d = await api('pedidos' + (verTodosPedidos ? '?todos=1' : '')); desenharPedidos(d.pedidos); }
  catch (e) { const l = $('#lista-pedidos'); if (l) l.innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}

function desenharPedidos(pedidos) {
  const el = $('#lista-pedidos'); if (!el) return;
  if (verTodosPedidos && pedidos.every((p) => ['novo', 'aceito', 'pronto'].includes(p.status)) && pedidos.length) { /* lista simples */ }
  if (!pedidos.length) { el.innerHTML = `<div class="vazio"><span class="circ">${ic('inbox')}</span><strong>Nenhum pedido em aberto agora</strong>Os pedidos da loja online aparecem aqui.</div>`; return; }
  el.innerHTML = `<div class="pedidos-col">${pedidos.map((p) => {
    const [st, cor] = STATUS[p.status] || [p.status, ''];
    const tel = p.cliente_telefone ? `55${p.cliente_telefone.replace(/^55/, '')}` : '';
    return `<div class="cartao pedido ${p.status}" data-id="${p.id}">
      <div class="cab"><strong>#${p.id} · ${hora(p.criado_em)}</strong><span class="etiqueta ${cor}">${st}</span></div>
      <div><strong>${esc(p.cliente_nome || '')}</strong> ${tel ? `· <a href="https://wa.me/${tel}" target="_blank">${esc(p.cliente_telefone)}</a>` : ''}</div>
      <div class="pequeno">${p.entrega ? `${ic('bike', 'ic-p')} Entrega: ${esc(p.endereco || '')}` : `${ic('store', 'ic-p')} Retirada no local`}</div>
      <ul>${p.itens.map((i) => `<li>${fmtQtd(i.quantidade, i.unidade)} ${esc(i.nome)}${i.adicionais.length ? ` <span class="suave">(${esc(i.adicionais.map((a) => a.nome).join(', '))})</span>` : ''}${i.observacao ? ` <em class="suave">— ${esc(i.observacao)}</em>` : ''}</li>`).join('')}</ul>
      ${p.observacao ? `<p class="pequeno">${ic('notebook-pen', 'ic-p')} ${esc(p.observacao)}</p>` : ''}
      <div class="pequeno">${FORMAS[p.forma_pagamento] ? ic(FORMAS[p.forma_pagamento].ic, 'ic-p') : ''} ${FORMAS[p.forma_pagamento]?.n || ''}${p.troco ? ` · troco para ${brl(p.valor_pago)} (${brl(p.troco)})` : ''}${p.taxa_entrega ? ` · entrega ${brl(p.taxa_entrega)}` : ''}</div>
      <div class="num" style="font-size:1.2rem;font-weight:800;margin-top:.3rem">${brl(p.total)}</div>
      <div class="acoes">
        ${p.status === 'novo' ? '<button class="bt primario mini" data-s="aceito">Aceitar</button><button class="bt perigo mini" data-s="cancelada">Recusar</button>' : ''}
        ${p.status === 'aceito' ? `<button class="bt mini" data-s="pronto">${p.entrega ? 'Saiu para entrega' : 'Pronto para retirar'}</button>` : ''}
        ${['aceito', 'pronto'].includes(p.status) ? '<button class="bt verde mini" data-s="concluida">Concluir</button><button class="bt perigo mini" data-s="cancelada">Cancelar</button>' : ''}
        ${tel && ['aceito', 'pronto'].includes(p.status) ? `<a class="bt mini" target="_blank" href="https://wa.me/${tel}?text=${encodeURIComponent(p.status === 'pronto' ? (p.entrega ? `Olá ${p.cliente_nome}! Seu pedido #${p.id} saiu para entrega 🛵` : `Olá ${p.cliente_nome}! Seu pedido #${p.id} está pronto para retirada ✅`) : `Olá ${p.cliente_nome}! Recebemos seu pedido #${p.id} e já estamos preparando 😊`)}">Avisar no WhatsApp</a>` : ''}
        <button class="bt mini fantasma" data-imp aria-label="Imprimir" title="Imprimir">${ic('printer', 'ic-p')}</button>
      </div></div>`;
  }).join('')}</div>`;
  $$('.pedido', el).forEach((card) => card.addEventListener('click', async (e) => {
    const p = pedidos.find((x) => x.id === Number(card.dataset.id));
    if (e.target.closest('[data-imp]')) {
      imprimirCupom({ numero: p.id, quando: p.criado_em, cliente: `${p.cliente_nome} ${p.entrega ? '- ' + (p.endereco || '') : '(retirada)'}`, subtotal: p.subtotal, desconto: p.desconto, taxa: p.taxa_entrega, total: p.total, forma: p.forma_pagamento, recebido: p.valor_pago, itens: p.itens.map((i) => ({ ...i, preco: i.preco_unit })) });
      return;
    }
    const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return;
    let corpo = { status: s };
    if (s === 'cancelada') {
      if (!(await confirmar(`Cancelar o pedido #${p.id}?`, { sim: 'Cancelar pedido', perigo: true }))) return;
    }
    if (s === 'concluida') {
      const forma = await escolherForma(p.forma_pagamento || 'pix', p.total);
      if (!forma) return;
      corpo.forma_pagamento = forma;
    }
    try { await api(`pedidos/${p.id}/status`, { metodo: 'POST', corpo }); toast('Pedido atualizado.', 'ok'); carregarPedidos(); verificarPedidos(); carregarCatalogo(); }
    catch (err) { toast(err.message, 'erro'); }
  }));
}

function escolherForma(atual, total) {
  return new Promise((ok) => {
    let forma = atual;
    modal({
      titulo: `Receber ${brl(total)}`,
      corpo: `<p class="suave">Como o cliente pagou?</p><div class="formas">${Object.entries(FORMAS).map(([k, f]) => `<button type="button" class="forma ${k === forma ? 'ativo' : ''}" data-f="${k}">${ic(f.ic)}${f.n}</button>`).join('')}</div>`,
      botoes: [{ texto: 'Voltar', acao: () => ok(null) }, { texto: 'Concluir pedido', classe: 'verde', acao: () => ok(forma) }],
      aoAbrir: (m) => $$('.forma', m).forEach((b) => b.addEventListener('click', () => { forma = b.dataset.f; $$('.forma', m).forEach((x) => x.classList.toggle('ativo', x === b)); })),
    });
  });
}

// ============================================================ PRODUTOS
let buscaProd = '';
let catProd = '';
async function telaProdutos(tela) {
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Produtos</h2>
      ${gestao() ? `<button class="bt" id="bt-cats">Categorias</button><button class="bt" id="bt-imp">Importar catálogo</button><button class="bt primario" id="bt-novo">${ic('plus')} Novo produto</button>` : ''}</div>
    ${gestao() && S.produtos.some((p) => !p.custo) ? `<div class="aviso pequeno">${ic('lightbulb')}<span>Cadastre o <strong>custo</strong> dos produtos para os relatórios e o assistente calcularem o lucro de verdade. Os preços do catálogo pronto são sugestões: revise antes de vender.</span></div>` : ''}
    <div class="linha" style="margin-bottom:.75rem"><input class="entrada" id="bp" placeholder="Buscar produto ou código…" value="${esc(buscaProd)}" style="flex:2" aria-label="Buscar produto">
      <select class="entrada" id="cp"><option value="">Todas as categorias</option>${S.categorias.map((c) => `<option value="${c.id}" ${String(c.id) === catProd ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
    <div class="cartao"><div class="lista-prod" id="lp"></div></div>`;
  $('#bp').addEventListener('input', (e) => { buscaProd = e.target.value; desenharListaProdutos(); });
  $('#cp').addEventListener('change', (e) => { catProd = e.target.value; desenharListaProdutos(); });
  $('#bt-novo')?.addEventListener('click', () => modalProduto());
  $('#bt-cats')?.addEventListener('click', modalCategorias);
  $('#bt-imp')?.addEventListener('click', modalImportar);
  desenharListaProdutos();
}

function desenharListaProdutos() {
  const el = $('#lp'); if (!el) return;
  const t = buscaProd.trim().toLowerCase();
  const lista = S.produtos.filter((p) => (!catProd || String(p.categoria_id) === catProd) && (!t || p.nome.toLowerCase().includes(t) || (p.codigo_barras || '').includes(t)));
  if (!lista.length) { el.innerHTML = `<div class="vazio"><span class="circ">${ic('package')}</span>Nenhum produto encontrado.</div>`; return; }
  el.innerHTML = lista.map((p) => {
    const baixo = p.controla_estoque && p.estoque <= p.estoque_minimo;
    return `<div class="lp" data-id="${p.id}">${imgProduto(p, 'mini-img')}
      <div><div class="n">${esc(p.nome)} ${!p.online ? '<span class="etiqueta">fora da loja online</span>' : ''}</div>
        <div class="suave pequeno">${esc(nomeCat(p.categoria_id))} · ${brl(p.preco)}/${SIGLA[p.unidade] || p.unidade}${gestao() && p.custo ? ` · custo ${brl(p.custo)}` : ''}</div></div>
      <div class="direita">${p.controla_estoque ? `<span class="etiqueta ${baixo ? 'vermelho' : 'verde'}">${fmtQtd(p.estoque, p.unidade)}</span>` : '<span class="etiqueta">sem controle</span>'}</div>
      ${gestao() ? '<div class="acoes-lp"><button class="bt mini" data-a="estoque">Estoque</button> <button class="bt mini" data-a="editar">Editar</button></div>' : ''}</div>`;
  }).join('');
  $$('.lp', el).forEach((l) => l.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const p = S.produtos.find((x) => x.id === Number(l.dataset.id));
    a === 'editar' ? modalProduto(p) : modalEstoque(p);
  }));
}

async function reduzirImagem(arquivo, max = 800) {
  const img = await createImageBitmap(arquivo);
  const escala = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.82));
  if (blob && blob.type === 'image/webp') return blob;
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}
async function enviarFoto(arquivo) {
  const blob = await reduzirImagem(arquivo);
  const r = await api('fotos', { metodo: 'POST', corpo: blob, bruto: true, tipo: blob.type });
  return r.url;
}

function modalProduto(p) {
  const novo = !p;
  p = p || { nome: '', unidade: 'un', preco: '', custo: '', controla_estoque: true, estoque: '', estoque_minimo: 0, codigo_barras: '', descricao: '', adicionais: [], online: true, categoria_id: S.filtroCat || null, foto: null };
  let foto = p.foto;
  let adicionais = (p.adicionais || []).map((a) => ({ ...a }));
  const opcoesUn = Object.entries(UNIDADES).map(([k, u]) => `<option value="${k}" ${k === p.unidade ? 'selected' : ''}>${u.nome} (${SIGLA[k] || k})</option>`).join('');
  const m = modal({
    titulo: novo ? 'Novo produto' : 'Editar produto', largo: true,
    corpo: `<form id="fp">
      <div class="linha">
        <div style="flex:0 0 120px">
          <div id="fp-foto" class="mini-img" style="width:120px;height:120px;border-radius:14px;background:#f1f2f4 center/cover no-repeat;display:flex;align-items:center;justify-content:center;font-size:2.4rem"></div>
          ${S.fotos ? `<label class="bt mini bloco" style="margin-top:.4rem">${ic('camera', 'ic-p')} Foto<input type="file" accept="image/*" id="fp-arq" hidden></label><button type="button" class="bt mini fantasma bloco" id="fp-sem">Remover</button>` : '<p class="dica">Fotos: aguardando configuração do armazenamento.</p>'}
        </div>
        <div style="flex:1 1 300px">
          <label class="campo"><span>Nome</span><input class="entrada" name="nome" value="${esc(p.nome)}" required maxlength="120" autofocus></label>
          <div class="linha">
            <label class="campo"><span>Categoria</span><select class="entrada" name="categoria_id"><option value="">Sem categoria</option>${S.categorias.map((c) => `<option value="${c.id}" ${c.id === p.categoria_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
            <label class="campo"><span>Vendido por</span><select class="entrada" name="unidade">${opcoesUn}</select></label>
          </div>
        </div>
      </div>
      <div class="linha">
        <label class="campo"><span>Preço de venda (R$)</span><input class="entrada" name="preco" inputmode="decimal" value="${p.preco === '' ? '' : String(p.preco).replace('.', ',')}" required></label>
        <label class="campo"><span>Custo (R$)</span><input class="entrada" name="custo" inputmode="decimal" value="${p.custo === '' ? '' : String(p.custo || 0).replace('.', ',')}"><div class="dica">Quanto você paga. Usado no cálculo de lucro.</div></label>
        <label class="campo"><span>Código de barras</span><input class="entrada" name="codigo_barras" value="${esc(p.codigo_barras || '')}" maxlength="50"></label>
      </div>
      <label class="check"><input type="checkbox" name="controla_estoque" ${p.controla_estoque ? 'checked' : ''}> Controlar estoque deste produto</label>
      <div class="linha" id="fp-estq">
        ${novo ? `<label class="campo"><span>Estoque atual</span><input class="entrada" name="estoque" inputmode="decimal" value=""></label>` : ''}
        <label class="campo"><span>Estoque mínimo (aviso)</span><input class="entrada" name="estoque_minimo" inputmode="decimal" value="${String(p.estoque_minimo || 0).replace('.', ',')}"></label>
      </div>
      <label class="campo"><span>Descrição (aparece na loja online)</span><textarea class="entrada" name="descricao" maxlength="500">${esc(p.descricao || '')}</textarea></label>
      <label class="check"><input type="checkbox" name="online" ${p.online ? 'checked' : ''}> Mostrar na loja online</label>
      <label class="campo"><span>Preparo</span><select class="entrada" name="setor">
        <option value="">Pronto para entregar (não vai para a cozinha)</option>
        ${setoresLoja().map((x) => `<option value="${esc(x.id)}" ${p.setor === x.id ? 'selected' : ''}>${esc(x.nome)} prepara</option>`).join('')}</select>
        <div class="dica">Itens com setor aparecem na tela Cozinha e saem na impressora do setor quando o pedido é enviado. Os setores ficam em Ajustes.</div></label>
      <h3 style="margin-top:.5rem">Adicionais / opcionais</h3>
      <p class="dica" style="margin-top:-.3rem">Ex.: bacon, borda recheada, embalagem para presente. O cliente escolhe na hora.</p>
      <div id="fp-adic"></div>
      <button type="button" class="bt mini" id="fp-add-adic">+ Adicional</button>
    </form>`,
    botoes: [
      ...(novo ? [] : [{ texto: 'Excluir', classe: 'perigo', acao: async () => {
        if (!(await confirmar(`Excluir "${p.nome}"? Ele some do catálogo, mas as vendas antigas continuam nos relatórios.`, { sim: 'Excluir', perigo: true }))) return;
        await api(`produtos/${p.id}`, { metodo: 'DELETE', corpo: {} }); await carregarCatalogo(); desenharListaProdutos(); toast('Produto excluído.', 'ok');
      } }]),
      { texto: 'Cancelar' },
      { texto: 'Salvar', classe: 'primario', acao: async (mm) => {
        const f = $('#fp', mm);
        if (!f.nome.value.trim()) { toast('Informe o nome.', 'erro'); return false; }
        const preco = lerNum(f.preco.value);
        if (!(preco >= 0)) { toast('Informe o preço.', 'erro'); return false; }
        const corpo = {
          nome: f.nome.value, categoria_id: f.categoria_id.value ? Number(f.categoria_id.value) : null, unidade: f.unidade.value,
          preco, custo: lerNum(f.custo.value) || 0, codigo_barras: f.codigo_barras.value, controla_estoque: f.controla_estoque.checked,
          estoque_minimo: lerNum(f.estoque_minimo.value) || 0, descricao: f.descricao.value, online: f.online.checked, foto: foto || '', setor: f.setor.value || null,
          adicionais: adicionais.filter((a) => a.nome.trim()).map((a) => ({ nome: a.nome, preco: lerNum(a.preco) || 0 })),
        };
        if (novo) corpo.estoque = lerNum(f.estoque.value) || 0;
        await api(novo ? 'produtos' : `produtos/${p.id}`, { metodo: novo ? 'POST' : 'PUT', corpo });
        await carregarCatalogo(); desenharListaProdutos(); toast('Produto salvo.', 'ok');
      } },
    ],
  });
  const desenharFoto = () => {
    const el = $('#fp-foto', m);
    el.style.backgroundImage = foto ? `url('${foto}')` : '';
    el.classList.toggle('ini', !foto); el.style.setProperty('--c', corCat(p.categoria_id));
    el.textContent = foto ? '' : (String(p.nome || '').trim()[0] || '').toUpperCase();
  };
  const desenharAdic = () => {
    $('#fp-adic', m).innerHTML = adicionais.map((a, i) => `<div class="linha" style="margin-bottom:.4rem;align-items:center" data-i="${i}">
      <input class="entrada" data-c="nome" value="${esc(a.nome)}" placeholder="Nome" style="flex:2">
      <input class="entrada" data-c="preco" value="${String(a.preco ?? '').replace('.', ',')}" placeholder="+ R$" inputmode="decimal" style="flex:1">
      <button type="button" class="bt mini fantasma icone" data-rm style="flex:0" aria-label="Remover adicional">${ic('x', 'ic-p')}</button></div>`).join('');
  };
  $('#fp-adic', m).addEventListener('input', (e) => { const l = e.target.closest('[data-i]'); if (l) adicionais[l.dataset.i][e.target.dataset.c] = e.target.value; });
  $('#fp-adic', m).addEventListener('click', (e) => { if (e.target.closest('[data-rm]')) { adicionais.splice(Number(e.target.closest('[data-i]').dataset.i), 1); desenharAdic(); } });
  $('#fp-add-adic', m).addEventListener('click', () => { adicionais.push({ nome: '', preco: '' }); desenharAdic(); });
  const ctrl = $('[name=controla_estoque]', m);
  const toggleEstq = () => $('#fp-estq', m).classList.toggle('oculto', !ctrl.checked);
  ctrl.addEventListener('change', toggleEstq); toggleEstq();
  $('#fp-arq', m)?.addEventListener('change', async (e) => {
    const arq = e.target.files[0]; if (!arq) return;
    try { toast('Enviando foto…'); foto = await enviarFoto(arq); desenharFoto(); } catch (err) { toast(err.message, 'erro'); }
  });
  $('#fp-sem', m)?.addEventListener('click', () => { foto = null; desenharFoto(); });
  desenharFoto(); desenharAdic();
}

async function modalEstoque(p) {
  const m = modal({
    titulo: `Estoque · ${p.nome}`,
    corpo: `<p>Estoque atual: <strong>${p.controla_estoque ? fmtQtd(p.estoque, p.unidade) : 'sem controle'}</strong></p>
      <div class="formas" style="grid-template-columns:repeat(3,1fr)">
        <button type="button" class="forma ativo" data-t="entrada">${ic('arrow-down-to-line')}Entrada</button>
        <button type="button" class="forma" data-t="saida">${ic('arrow-up-from-line')}Perda / saída</button>
        <button type="button" class="forma" data-t="ajuste">${ic('calculator')}Contagem</button></div>
      <label class="campo"><span id="es-rot">Quantidade que chegou (${SIGLA[p.unidade] || p.unidade})</span><input class="entrada" id="es-q" inputmode="decimal" autofocus></label>
      <label class="campo" id="es-custo-c"><span>Custo unitário desta compra (opcional)</span><input class="entrada" id="es-c" inputmode="decimal" placeholder="${p.custo ? String(p.custo).replace('.', ',') : ''}"></label>
      <label class="campo"><span>Motivo / nota fiscal</span><input class="entrada" id="es-m" maxlength="120"></label>
      <h3>Últimas movimentações</h3><div id="es-hist" class="pequeno suave">Carregando…</div>`,
    botoes: [{ texto: 'Fechar' }, { texto: 'Registrar', classe: 'primario', acao: async (mm) => {
      const q = lerNum($('#es-q', mm).value);
      if (!Number.isFinite(q)) { toast('Informe a quantidade.', 'erro'); return false; }
      const r = await api(`produtos/${p.id}/estoque`, { metodo: 'POST', corpo: { tipo, quantidade: q, motivo: $('#es-m', mm).value, custo: lerNum($('#es-c', mm).value) } });
      toast(`Estoque atualizado: ${fmtQtd(r.estoque, p.unidade)}`, 'ok');
      await carregarCatalogo(); desenharListaProdutos();
    } }],
  });
  let tipo = 'entrada';
  const rotulos = { entrada: 'Quantidade que chegou', saida: 'Quantidade perdida / retirada', ajuste: 'Quantidade contada na prateleira' };
  $$('[data-t]', m).forEach((b) => b.addEventListener('click', () => {
    tipo = b.dataset.t; $$('[data-t]', m).forEach((x) => x.classList.toggle('ativo', x === b));
    $('#es-rot', m).textContent = `${rotulos[tipo]} (${SIGLA[p.unidade] || p.unidade})`;
    $('#es-custo-c', m).classList.toggle('oculto', tipo !== 'entrada');
  }));
  try {
    const { movimentos } = await api(`produtos/${p.id}/movimentos`);
    $('#es-hist', m).innerHTML = movimentos.length ? `<table class="tabela">${movimentos.slice(0, 15).map((mv) => `<tr><td>${dataHora(mv.criado_em)}</td><td>${esc(mv.tipo)}</td><td class="num" style="color:${mv.quantidade < 0 ? 'var(--vermelho)' : 'var(--verde)'}">${mv.quantidade > 0 ? '+' : ''}${fmtQtd(mv.quantidade, p.unidade)}</td><td class="num">${fmtQtd(mv.saldo ?? 0, p.unidade)}</td><td>${esc(mv.referencia || '')}</td></tr>`).join('')}</table>` : 'Nenhuma movimentação ainda.';
  } catch { $('#es-hist', m).textContent = ''; }
}

function modalCategorias() {
  const desenhar = (m) => {
    $('#cat-lista', m).innerHTML = S.categorias.map((c) => `<div class="linha" style="align-items:center;margin-bottom:.4rem" data-id="${c.id}">
      <span class="ini" style="--c:${corCat(c.id)};flex:0 0 44px;width:44px;height:44px;border-radius:10px">${esc((c.nome.trim()[0] || '?').toUpperCase())}</span>
      <input class="entrada" data-c="nome" value="${esc(c.nome)}" maxlength="60" style="flex:3">
      <button class="bt mini" data-a="salvar" style="flex:0">Salvar</button><button class="bt mini perigo icone" data-a="excluir" style="flex:0" aria-label="Excluir categoria">${ic('trash-2', 'ic-p')}</button></div>`).join('') || '<p class="suave">Nenhuma categoria.</p>';
  };
  const m = modal({
    titulo: 'Categorias', largo: true,
    corpo: `<div id="cat-lista"></div><hr style="border:0;border-top:1px solid var(--borda);margin:1rem 0">
      <div class="linha"><input class="entrada" id="cat-n" placeholder="Nova categoria" maxlength="60" style="flex:3"><button class="bt primario" id="cat-add" style="flex:0">Adicionar</button></div>`,
    botoes: [{ texto: 'Fechar', acao: () => { renderizar(); } }],
  });
  desenhar(m);
  $('#cat-add', m).addEventListener('click', async () => {
    try { await api('categorias', { metodo: 'POST', corpo: { nome: $('#cat-n', m).value, icone: '' } }); $('#cat-n', m).value = ''; await carregarCatalogo(); desenhar(m); }
    catch (e) { toast(e.message, 'erro'); }
  });
  $('#cat-lista', m).addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const l = e.target.closest('[data-id]'); const id = l.dataset.id;
    try {
      if (a === 'salvar') { await api(`categorias/${id}`, { metodo: 'PUT', corpo: { nome: $('[data-c=nome]', l).value, icone: S.categorias.find((c) => String(c.id) === String(id))?.icone || '' } }); toast('Categoria salva.', 'ok'); }
      if (a === 'excluir') { if (!window.confirm('Excluir esta categoria? Os produtos dela ficam "sem categoria".')) return; await api(`categorias/${id}`, { metodo: 'DELETE', corpo: {} }); }
      await carregarCatalogo(); desenhar(m);
    } catch (err) { toast(err.message, 'erro'); }
  });
}

async function modalImportar() {
  if (!SEGMENTOS.length) { const d = await api('segmentos'); SEGMENTOS = d.segmentos; }
  let sel = null;
  modal({
    titulo: 'Importar catálogo pronto', largo: true,
    corpo: `<p class="suave">Adiciona os produtos de um segmento ao seu catálogo. Produtos com o mesmo nome não são duplicados.</p>
      <div class="segmentos">${SEGMENTOS.filter((s) => s.produtos).map((s) => `<button type="button" class="segmento" data-s="${s.id}">${icSeg(s.id)}<span class="n">${esc(s.nome)}</span><span class="q">${s.produtos} produtos</span></button>`).join('')}</div>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Importar', classe: 'primario', acao: async () => {
      if (!sel) { toast('Escolha um segmento.', 'erro'); return false; }
      const r = await api('catalogo/importar', { metodo: 'POST', corpo: { segmento: sel } });
      await carregarCatalogo(); renderizar(); toast(`${r.importados} produtos importados.`, 'ok');
    } }],
    aoAbrir: (m) => $$('.segmento', m).forEach((b) => b.addEventListener('click', () => { sel = b.dataset.s; $$('.segmento', m).forEach((x) => x.classList.toggle('ativo', x === b)); })),
  });
}

// ============================================================ RELATÓRIOS
let periodoRel = 'hoje';
async function telaRelatorios(tela) {
  const P = { hoje: 'Hoje', ontem: 'Ontem', '7d': '7 dias', '30d': '30 dias', mes: 'Este mês', mes_anterior: 'Mês anterior' };
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Relatórios</h2><a class="bt" href="#assistente">${ic('sparkles')} Perguntar ao assistente</a></div>
    <div class="chips" role="group" aria-label="Período">${Object.entries(P).map(([k, n]) => `<button class="chip ${k === periodoRel ? 'ativo' : ''}" data-p="${k}">${n}</button>`).join('')}</div>
    <div id="rel">${esqueleto()}</div>`;
  $$('[data-p]', tela).forEach((b) => b.addEventListener('click', () => { periodoRel = b.dataset.p; telaRelatorios(tela); }));
  let r;
  try { r = await api(`relatorios?periodo=${periodoRel}`); } catch (e) { $('#rel').innerHTML = `<div class="aviso erro">${ic('circle-alert')}<span>${esc(e.message)}</span></div>`; return; }
  // período anterior de mesmo tamanho (só leitura), para mostrar a variação nos cartões
  let ant = null;
  try {
    const fuso = S.loja.fuso_minutos * 60000, DIA = 86400000, dias = Math.max(1, r.periodo.dias || 1);
    const ini = new Date(r.periodo.ini).getTime();
    const dia = (t) => new Date(t + fuso).toISOString().slice(0, 10);
    ant = await api(`relatorios?periodo=custom&de=${dia(ini - dias * DIA)}&ate=${dia(ini - DIA)}`);
  } catch { ant = null; }
  if (!$('#rel')) return;
  const semCusto = r.faturamento > 0 && r.custo === 0;
  const hora = periodoRel === 'hoje' || periodoRel === 'ontem';
  const serie = hora
    ? Array.from({ length: 24 }, (_, h) => ({ rot: `${h}h`, v: r.por_hora.find((x) => x.hora === h)?.total || 0 })).filter((x, i) => i >= 6 || x.v)
    : diasDoPeriodo(r.periodo).map((d) => ({ rot: d.slice(8, 10) + '/' + d.slice(5, 7), v: r.por_dia.find((x) => x.dia === d)?.faturamento || 0 }));
  const maxV = Math.max(...serie.map((s) => s.v), 1);
  const maxF = Math.max(...r.por_forma.map((f) => f.total), 1);
  const vazioTxt = { hoje: 'Sem vendas hoje ainda', ontem: 'Nenhuma venda ontem' }[periodoRel] || 'Sem vendas neste período';
  // variação: só aparece quando o período anterior tem dado
  const variacao = (atual, antes) => {
    if (!ant || !(antes > 0)) return '';
    const pc = Math.round(((atual - antes) / antes) * 100);
    const cls = pc > 0 ? 'sobe' : pc < 0 ? 'desce' : 'igual';
    return `<span class="var ${cls}" title="Em relação ao período anterior de mesmo tamanho">${ic(pc > 0 ? 'trending-up' : pc < 0 ? 'trending-down' : 'minus', 'ic-p')}${pc > 0 ? '+' : ''}${pc}% <span>vs. anterior</span></span>`;
  };
  const kpi = (icone, rotulo, valor, moeda, extra = '') => `<div class="cartao kpi"><div class="rotulo"><span class="bolha">${ic(icone, 'ic-p')}</span>${rotulo}</div>
    <div class="valor" ${valor === null ? '' : `data-conta="${valor}" data-moeda="${moeda ? 1 : 0}"`}>${valor === null ? '—' : moeda ? brl(0) : '0'}</div>${extra}</div>`;
  const antSemCusto = !ant || (ant.faturamento > 0 && ant.custo === 0);
  $('#rel').innerHTML = `
    <div class="grade k4">
      ${kpi('trending-up', 'Faturamento', r.faturamento, true, variacao(r.faturamento, ant?.faturamento))}
      ${kpi('receipt', 'Vendas', r.vendas, false, `${variacao(r.vendas, ant?.vendas)}${r.canceladas ? `<div class="suave pequeno" style="margin-top:.3rem">${r.canceladas} cancelada(s)</div>` : ''}`)}
      ${kpi('shopping-bag', 'Ticket médio', r.ticket_medio, true, variacao(r.ticket_medio, ant?.ticket_medio))}
      ${kpi('wallet', 'Lucro bruto', semCusto ? null : r.lucro_bruto, true, `${semCusto || antSemCusto ? '' : variacao(r.lucro_bruto, ant?.lucro_bruto)}<div class="suave pequeno" style="margin-top:.3rem">${semCusto ? 'cadastre o custo dos produtos' : 'estimado pelo custo'}</div>`)}
    </div>
    <div class="cartao" style="margin-top:1rem"><h3>${ic('chart-column')} ${hora ? 'Vendas por hora' : 'Vendas por dia'}</h3>
      ${serie.some((s) => s.v) ? `<div class="grafico"><div class="barras" id="barras">${serie.map((s, i) => `<div class="b ${s.v ? '' : 'zero'}" style="height:${(s.v / maxV) * 100}%;--i:${i}" data-r="${esc(s.rot)}" data-v="${s.v}" role="img" aria-label="${esc(s.rot)}: ${brl(s.v)}"></div>`).join('')}</div>
        <div class="eixo">${serie.map((s, i) => `<span>${serie.length > 16 && i % Math.ceil(serie.length / 10) ? '' : s.rot}</span>`).join('')}</div></div>`
        : `<div class="grafico-vazio"><div><span class="circ">${ic('chart-column')}</span><strong>${vazioTxt}</strong><span class="pequeno">As vendas aparecem aqui assim que forem registradas.</span></div></div>`}</div>
    <div class="grade" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));margin-top:1rem">
      <div class="cartao"><h3>${ic('credit-card')} Formas de pagamento</h3>${r.por_forma.length ? r.por_forma.map((f) => `<div class="barra-h"><span class="r">${FORMAS[f.forma] ? ic(FORMAS[f.forma].ic, 'ic-p') : ''}${FORMAS[f.forma]?.n || f.forma}</span><span class="trilho"><i style="width:${(f.total / maxF) * 100}%"></i></span><span class="v">${brl(f.total)}</span></div>`).join('')
        : `<div class="vazio-mini"><span class="circ">${ic('credit-card')}</span>Nenhum pagamento no período.</div>`}
        ${r.por_origem.length ? `<p class="pequeno suave" style="margin-top:.8rem">${r.por_origem.map((o) => `${origemRotulo(o.origem)}: ${o.vendas} vendas · ${brl(o.total)}`).join(' &nbsp;|&nbsp; ')}</p>` : ''}</div>
      <div class="cartao"><h3>${ic('package')} Estoque baixo</h3>${r.estoque_baixo.length ? `<table class="tabela">${r.estoque_baixo.slice(0, 12).map((p) => `<tr><td>${esc(p.nome)}</td><td class="direita"><span class="etiqueta vermelho num">${fmtQtd(p.estoque, p.unidade)}</span></td><td class="suave pequeno direita num">mín. ${fmtQtd(p.estoque_minimo, p.unidade)}</td></tr>`).join('')}</table>`
        : `<div class="vazio-mini ok"><span class="circ">${ic('circle-check')}</span>Nenhum produto abaixo do mínimo.</div>`}</div>
    </div>
    <div class="cartao" style="margin-top:1rem"><h3>${ic('trending-up')} Mais vendidos</h3><div class="rolagem-x">${r.top_produtos.length ? `<table class="tabela"><tr><th>Produto</th><th class="direita">Quantidade</th><th class="direita">Faturamento</th>${semCusto ? '' : '<th class="direita">Lucro</th>'}</tr>
      ${r.top_produtos.map((t) => `<tr><td>${esc(t.nome)}</td><td class="direita num">${fmtQtd(t.quantidade, t.unidade)}</td><td class="direita num">${brl(t.total)}</td>${semCusto ? '' : `<td class="direita num">${t.custo ? brl(t.total - t.custo) : '—'}</td>`}</tr>`).join('')}</table>`
        : `<div class="vazio-mini"><span class="circ">${ic('shopping-bag')}</span>Os produtos mais vendidos aparecem aqui.</div>`}</div></div>`;
  contarNumeros($('#rel'));
  // dica do gráfico (tooltip)
  const barras = $('#barras');
  if (barras) {
    const dica = document.createElement('div'); dica.className = 'dica-grafico oculto'; barras.parentElement.appendChild(dica);
    const mostrar = (b) => { const rb = b.getBoundingClientRect(), rp = barras.parentElement.getBoundingClientRect();
      dica.innerHTML = `${esc(b.dataset.r)}<b>${brl(Number(b.dataset.v))}</b>`; dica.style.left = `${rb.left - rp.left + rb.width / 2}px`;
      dica.style.top = `${Math.max(0, rb.top - rp.top - 6)}px`; dica.classList.remove('oculto'); };
    barras.addEventListener('pointerover', (e) => { const b = e.target.closest('.b'); if (b) mostrar(b); });
    barras.addEventListener('pointerleave', () => dica.classList.add('oculto'));
  }
}
function diasDoPeriodo(p) {
  const fuso = S.loja.fuso_minutos * 60000;
  const out = [];
  for (let t = new Date(p.ini).getTime(); t < new Date(p.fim).getTime() && out.length < 62; t += 86400000) out.push(new Date(t + fuso).toISOString().slice(0, 10));
  return out;
}

// ============================================================ ASSISTENTE IA
function markdownSimples(texto) {
  const linhas = esc(texto).split('\n');
  let html = ''; let lista = false;
  for (let l of linhas) {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const item = l.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)/);
    if (item) { if (!lista) { html += '<ul>'; lista = true; } html += `<li>${item[1]}</li>`; continue; }
    if (lista) { html += '</ul>'; lista = false; }
    const tit = l.match(/^#{1,4}\s+(.*)/);
    if (tit) html += `<p><b>${tit[1]}</b></p>`;
    else if (l.trim()) html += `<p>${l}</p>`;
  }
  return html + (lista ? '</ul>' : '');
}

async function telaAssistente(tela) {
  const SUG = ['Faça um resumo da minha semana', 'Quais produtos estão parados no estoque?', 'O que preciso comprar para repor?', 'Compare os últimos 30 dias com o mês anterior', 'Qual o melhor horário de vendas?', 'Quais produtos dão mais lucro?'];
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Assistente <span class="ia-selo">Vend<b>AI</b></span></h2><span class="suave pequeno" id="ia-uso"></span></div>
    <div id="ia-aviso"></div>
    <div class="cartao" style="max-width:860px">
      <div class="sugestoes">${SUG.map((s) => `<button class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="chat" id="chat"></div>
      <form id="ia-f" class="linha" style="margin-top:1rem"><input class="entrada" id="ia-q" placeholder="Pergunte sobre suas vendas, estoque, lucro…" maxlength="1000" style="flex:5" autocomplete="off"><button class="bt primario" style="flex:0 0 auto">Enviar</button></form>
      <p class="dica">O assistente usa os números da sua loja (vendas, estoque e custos). Confira decisões importantes nos relatórios.</p>
    </div>`;
  const chat = $('#chat');
  const desenharChat = () => {
    chat.innerHTML = S.iaHistorico.length ? S.iaHistorico.map((m) => `<div class="msg ${m.papel}">${m.papel === 'assistente' ? markdownSimples(m.texto) : esc(m.texto)}</div>`).join('')
      : `<div class="vazio"><span class="circ">${ic('sparkles')}</span>Pergunte o que quiser sobre o seu negócio. Ex.: "quanto vendi de cimento esse mês?"</div>`;
    chat.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  desenharChat();
  try {
    const u = await api('ia');
    $('#ia-uso').textContent = u.ativa ? `${u.restantes} de ${u.limite} perguntas hoje` : '';
    if (!u.ativa) $('#ia-aviso').innerHTML = '<div class="aviso" style="display:block">O assistente de IA ainda não foi ativado neste servidor (falta a chave da API).</div>';
  } catch { /* segue */ }
  const perguntar = async (q) => {
    q = q.trim(); if (!q) return;
    const historico = S.iaHistorico.slice(-6);
    S.iaHistorico.push({ papel: 'usuario', texto: q });
    desenharChat();
    const pensando = document.createElement('div'); pensando.className = 'msg assistente suave digitando'; pensando.textContent = 'Analisando seus números';
    chat.appendChild(pensando); pensando.scrollIntoView({ block: 'nearest' });
    $('#ia-q').value = '';
    try {
      const r = await api('ia', { metodo: 'POST', corpo: { pergunta: q, historico } });
      S.iaHistorico.push({ papel: 'assistente', texto: r.resposta });
      $('#ia-uso').textContent = `${r.restantes} perguntas restantes hoje`;
    } catch (e) { S.iaHistorico.push({ papel: 'assistente', texto: `Não consegui responder: ${e.message}` }); }
    desenharChat();
  };
  $('#ia-f').addEventListener('submit', (e) => { e.preventDefault(); perguntar($('#ia-q').value); });
  $$('[data-s]', tela).forEach((b) => b.addEventListener('click', () => perguntar(b.dataset.s)));
}

// ============================================================ AJUSTES
async function telaAjustes(tela) {
  const l = S.loja;
  const link = `${location.origin}/${l.slug}`;
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Ajustes</h2></div>
    <div class="cartao"><h3>${ic('globe')} Sua loja online</h3>
      <p>Compartilhe este link no Instagram, WhatsApp ou num QR code no balcão:</p>
      <div class="linha" style="align-items:center"><input class="entrada" readonly value="${esc(link)}" style="flex:3" id="aj-link">
        <button class="bt" id="aj-copiar" style="flex:0 0 auto">Copiar</button><a class="bt primario" href="${esc(link)}" target="_blank" style="flex:0 0 auto">Abrir</a></div></div>
    ${dono() ? `<div class="cartao"><div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
      <div><h3 style="margin:0">${ic('compass')} Ramo de atendimento</h3><p class="suave" style="margin:.3rem 0 0" id="aj-ramo">…</p></div>
      <button class="bt" id="aj-trocar-ramo">Trocar ramo ou tela do caixa</button></div></div>` : ''}
    ${dono() ? `<div class="cartao"><h3>${ic('store')} Dados da loja</h3><form id="f-loja">
      <div class="linha"><label class="campo"><span>Nome da loja</span><input class="entrada" name="nome" value="${esc(l.nome)}" maxlength="80" required></label>
        <label class="campo"><span>Endereço online</span><div class="prefixo"><span class="pre">${esc(location.host)}/</span><input class="entrada" name="slug" value="${esc(l.slug)}" maxlength="40"></div></label></div>
      <div class="linha"><label class="campo"><span>WhatsApp (recebe os pedidos)</span><input class="entrada" name="whatsapp" value="${esc(l.whatsapp || '')}" inputmode="tel"></label>
        <label class="campo"><span>Cidade</span><input class="entrada" name="cidade" value="${esc(l.cidade || '')}"></label></div>
      <label class="campo"><span>Endereço</span><input class="entrada" name="endereco" value="${esc(l.endereco || '')}" maxlength="160"></label>
      <label class="campo"><span>Horário de funcionamento</span><input class="entrada" name="horario" value="${esc(l.horario || '')}" maxlength="200" placeholder="Ex.: Seg a sáb, 8h às 18h"></label>
      <div class="linha" style="align-items:center">
        <label class="campo" style="flex:0 0 140px"><span>Cor da loja</span><input type="color" name="cor" value="${esc(l.cor || '#ff6b1a')}" style="width:100%;height:44px;border:1px solid var(--borda);border-radius:10px;background:#fff"></label>
        <div class="campo"><span style="display:block;font-size:.85rem;font-weight:600;margin-bottom:.3rem">Logo</span>
          <div class="linha" style="align-items:center"><div id="aj-logo" class="mini-img" style="flex:0 0 56px;width:56px;height:56px;border-radius:12px;background:#f1f2f4 center/cover no-repeat"></div>
          ${S.fotos ? '<label class="bt mini" style="flex:0 0 auto">Enviar logo<input type="file" accept="image/*" id="aj-logo-arq" hidden></label><button type="button" class="bt mini fantasma" id="aj-logo-rm" style="flex:0 0 auto">Remover</button>' : '<span class="dica">Fotos ainda não configuradas.</span>'}</div></div>
      </div>
      <h3 style="margin-top:.5rem">Pedidos online</h3>
      <label class="check"><input type="checkbox" name="aceita_pedidos" ${l.aceita_pedidos ? 'checked' : ''}> Receber pedidos pela loja online</label>
      <label class="check"><input type="checkbox" name="faz_entrega" ${l.faz_entrega ? 'checked' : ''}> Faz entrega</label>
      <label class="check"><input type="checkbox" name="faz_retirada" ${l.faz_retirada ? 'checked' : ''}> Cliente pode retirar no local</label>
      <div class="linha"><label class="campo"><span>Taxa de entrega (R$)</span><input class="entrada" name="taxa_entrega" inputmode="decimal" value="${String(l.taxa_entrega || 0).replace('.', ',')}"></label>
        <label class="campo"><span>Pedido mínimo (R$)</span><input class="entrada" name="pedido_minimo" inputmode="decimal" value="${String(l.pedido_minimo || 0).replace('.', ',')}"></label></div>
      <button class="bt primario">Salvar dados da loja</button></form></div>
    <div class="cartao"><h3>${ic('utensils')} Mesas e comandas</h3>
      <p class="dica" style="margin-top:-.3rem">Para restaurante, bar e lanchonete com consumo no local: o garçom abre a mesa, lança os pedidos, a cozinha vê na tela dela e o caixa fecha a conta.</p>
      <form id="f-mesas">
        <label class="check"><input type="checkbox" name="usa_mesas" ${l.usa_mesas ? 'checked' : ''}> Usar mesas e comandas</label>
        <div class="linha"><label class="campo"><span>Taxa de serviço (%)</span><input class="entrada" name="taxa_servico_pct" inputmode="decimal" value="${String(l.taxa_servico_pct ?? 10).replace('.', ',')}"><div class="dica">Sugerida no fechamento; o caixa pode tirar se o cliente pedir.</div></label>
          <label class="campo"><span>Quantas mesas tem o salão?</span><input class="entrada" name="qtd" inputmode="numeric" placeholder="Ex.: 20"><div class="dica">Cria Mesa 1, Mesa 2… (as que já existem são mantidas).</div></label></div>
        <button class="bt primario">Salvar mesas</button></form>
      <div id="aj-mesas" style="margin-top:.8rem"></div></div>
    <div class="cartao"><h3>${ic('printer')} Setores e impressoras</h3>
      <p class="dica" style="margin-top:-.3rem">Os setores (ex.: Cozinha, Choperia, Bar) recebem os pedidos na tela Cozinha e na impressora térmica de cada um. A impressora do <strong>Caixa</strong> imprime pré-contas e cupons.</p>
      <div id="aj-setores"></div>
      <div id="aj-imps" style="margin-top:1rem">${esqueleto()}</div></div>
    <div class="cartao"><div style="display:flex;justify-content:space-between;align-items:center"><h3>${ic('users')} Usuários</h3><button class="bt mini primario" id="aj-novo-u">${ic('plus', 'ic-p')} Novo usuário</button></div>
      <p class="dica">Dono: tudo. Gerente: produtos, estoque, relatórios e assistente. Caixa: vender, pedidos, caixa e fechar contas. Garçom: abre mesas e lança pedidos (não recebe pagamento).</p>
      <div id="aj-usuarios" class="rolagem-x">${esqueleto()}</div></div>` : ''}
    <div class="cartao"><label class="interruptor"><span><h3 style="margin:0">${ic('sparkles')} Som ao concluir a venda</h3><span class="suave pequeno">Um bip curto confirma cada venda. Vale só para este aparelho.</span></span>
      <input type="checkbox" id="aj-som" ${somVendaLigado() ? 'checked' : ''} aria-label="Som ao concluir a venda"></label></div>
    <div class="cartao"><h3>${ic('key-round')} Minha conta</h3><p class="suave">${esc(S.usuario.nome)} · ${esc(S.usuario.email)} · ${PAPEL_NOME[S.usuario.papel] || esc(S.usuario.papel)}</p>
      <form id="f-conta"><div class="linha">
        <label class="campo"><span>Senha atual</span><input class="entrada" type="password" name="senha_atual" required autocomplete="current-password"></label>
        <label class="campo"><span>Nova senha (opcional)</span><input class="entrada" type="password" name="senha_nova" minlength="8" autocomplete="new-password"></label>
        <label class="campo"><span>Novo PIN (opcional)</span><input class="entrada" type="password" name="pin_novo" inputmode="numeric" maxlength="6" autocomplete="off"></label></div>
        <button class="bt">Atualizar acesso</button></form></div>
    <div class="assinatura" style="margin-top:1.5rem">uma solução ${logoTak()} · <a href="https://wa.me/5567976011298" target="_blank" rel="noopener">Suporte no WhatsApp</a></div>`;
  $('#aj-som').addEventListener('change', (e) => { guardar('vendai_som_venda', e.target.checked); if (e.target.checked) somVenda(); toast(e.target.checked ? 'Som da venda ligado.' : 'Som da venda desligado.'); });
  $('#aj-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado!', 'ok'); } catch { $('#aj-link').select(); } });
  $('#f-conta').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      await api('conta', { metodo: 'PUT', corpo: { senha_atual: f.senha_atual.value, senha_nova: f.senha_nova.value || undefined, pin_novo: f.pin_novo.value || undefined } });
      if (f.pin_novo.value) guardar(`vendai_pin_${S.usuario.id}`, await hashLocal(f.pin_novo.value));
      f.reset(); toast('Acesso atualizado.', 'ok');
    } catch (err) { toast(err.message, 'erro'); }
  });
  if (!dono()) return;
  $('#aj-trocar-ramo').addEventListener('click', () => mostrarBoasVindas(false));
  carregarSegmentos().then((ss) => {
    const seg = ss.find((x) => x.id === l.segmento);
    $('#aj-ramo').textContent = `${seg ? seg.nome : 'Não definido'} · tela do caixa: ${MODOS[l.modo_tela]?.n || 'Cardápio'}`;
  }).catch(() => {});
  let logo = l.logo;
  const desenharLogo = () => { $('#aj-logo').style.backgroundImage = logo ? `url('${logo}')` : ''; };
  desenharLogo();
  $('#aj-logo-arq')?.addEventListener('change', async (e) => { const a = e.target.files[0]; if (!a) return; try { logo = await enviarFoto(a); desenharLogo(); } catch (err) { toast(err.message, 'erro'); } });
  $('#aj-logo-rm')?.addEventListener('click', () => { logo = ''; desenharLogo(); });
  $('#f-loja').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      const r = await api('loja', { metodo: 'PUT', corpo: {
        nome: f.nome.value, slug: f.slug.value, whatsapp: f.whatsapp.value, cidade: f.cidade.value, endereco: f.endereco.value, horario: f.horario.value,
        cor: f.cor.value, logo: logo || '', aceita_pedidos: f.aceita_pedidos.checked, faz_entrega: f.faz_entrega.checked, faz_retirada: f.faz_retirada.checked,
        taxa_entrega: lerNum(f.taxa_entrega.value) || 0, pedido_minimo: lerNum(f.pedido_minimo.value) || 0,
      } });
      S.loja = r; guardar('vendai_sessao', { ...ler('vendai_sessao', {}), loja: r });
      toast('Dados da loja salvos.', 'ok'); montarPainel();
    } catch (err) { toast(err.message, 'erro'); }
  });
  const carregarUsuarios = async () => {
    const { usuarios } = await api('usuarios');
    $('#aj-usuarios').innerHTML = `<table class="tabela"><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th></th></tr>${usuarios.map((u) => `<tr>
      <td>${esc(u.nome)} ${u.ativo ? '' : '<span class="etiqueta vermelho">inativo</span>'}</td><td>${esc(u.email)}</td><td>${PAPEL_NOME[u.papel] || esc(u.papel)}</td>
      <td class="direita">${u.id !== S.usuario.id ? `<button class="bt mini" data-u="${u.id}">Editar</button>` : '<span class="suave pequeno">você</span>'}</td></tr>`).join('')}</table>`;
    $$('[data-u]', $('#aj-usuarios')).forEach((b) => b.addEventListener('click', () => modalUsuario(usuarios.find((u) => u.id === Number(b.dataset.u)), carregarUsuarios)));
  };
  $('#aj-novo-u').addEventListener('click', () => modalUsuario(null, carregarUsuarios));
  const carregarMesasAj = async () => {
    if (!S.loja.usa_mesas) { $('#aj-mesas').innerHTML = ''; return; }
    const { mesas } = await api('mesas');
    $('#aj-mesas').innerHTML = mesas.length ? `<div class="chips" style="flex-wrap:wrap">${mesas.map((m) => `<span class="chip">${esc(m.nome)}
      <button type="button" class="bt mini fantasma" data-ren="${m.id}" title="Renomear">${ic('pencil', 'ic-p')}</button><button type="button" class="bt mini fantasma" data-rm="${m.id}" title="Remover">${ic('x', 'ic-p')}</button></span>`).join('')}
      <button type="button" class="chip" id="aj-mesa-nova">+ Mesa avulsa</button></div>` : '<p class="suave pequeno">Nenhuma mesa criada ainda.</p>';
    $$('[data-rm]', $('#aj-mesas')).forEach((b) => b.addEventListener('click', async () => {
      try { await api(`mesas/${b.dataset.rm}`, { metodo: 'DELETE' }); carregarMesasAj(); } catch (err) { toast(err.message, 'erro'); }
    }));
    $$('[data-ren]', $('#aj-mesas')).forEach((b) => b.addEventListener('click', async () => {
      const nome = prompt('Novo nome da mesa:', mesas.find((m) => m.id === Number(b.dataset.ren))?.nome || '');
      if (!nome) return;
      try { await api(`mesas/${b.dataset.ren}`, { metodo: 'PUT', corpo: { nome } }); carregarMesasAj(); } catch (err) { toast(err.message, 'erro'); }
    }));
    $('#aj-mesa-nova')?.addEventListener('click', async () => {
      const nome = prompt('Nome da mesa (ex.: Varanda 1, Balcão 3):'); if (!nome) return;
      try { await api('mesas', { metodo: 'POST', corpo: { nome } }); carregarMesasAj(); } catch (err) { toast(err.message, 'erro'); }
    });
  };
  carregarMesasAj().catch(() => {});
  cartaoImpressao().catch((err) => { $('#aj-imps').textContent = err.message; });
  $('#f-mesas').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      const qtd = Math.round(lerNum(f.qtd.value) || 0);
      const r = await api('loja', { metodo: 'PUT', corpo: { usa_mesas: f.usa_mesas.checked || qtd > 0, taxa_servico_pct: lerNum(f.taxa_servico_pct.value) || 0 } });
      if (qtd > 0) await api('mesas/gerar', { metodo: 'POST', corpo: { quantidade: qtd } });
      S.loja = { ...r, usa_mesas: f.usa_mesas.checked || qtd > 0 };
      guardar('vendai_sessao', { ...ler('vendai_sessao', {}), loja: S.loja });
      toast('Mesas salvas.', 'ok'); montarPainel();
    } catch (err) { toast(err.message, 'erro'); }
  });
  carregarUsuarios().catch((e) => { $('#aj-usuarios').textContent = e.message; });
}

// ---------------------------------------------------------------- setores, impressoras e ponte
async function cartaoImpressao() {
  const desenharSetores = () => {
    $('#aj-setores').innerHTML = `<div class="chips" style="flex-wrap:wrap">${setoresLoja().map((x) => `<span class="chip">${esc(x.nome)}
      <button type="button" class="bt mini fantasma" data-sren="${esc(x.id)}" title="Renomear">${ic('pencil', 'ic-p')}</button>
      ${setoresLoja().length > 1 ? `<button type="button" class="bt mini fantasma" data-srm="${esc(x.id)}" title="Remover">${ic('x', 'ic-p')}</button>` : ''}</span>`).join('')}
      <button type="button" class="chip" id="aj-setor-novo">${ic('plus', 'ic-p')} Novo setor</button></div>`;
    const salvar = async (lista) => {
      try {
        const r = await api('loja', { metodo: 'PUT', corpo: { setores: lista } });
        S.loja = r; guardar('vendai_sessao', { ...ler('vendai_sessao', {}), loja: r }); desenharSetores(); cartaoImpressao();
      } catch (err) { toast(err.message, 'erro'); }
    };
    $('#aj-setor-novo').addEventListener('click', () => { const n = prompt('Nome do setor (ex.: Choperia, Pizzaria, Sobremesas):'); if (n?.trim()) salvar([...setoresLoja(), { nome: n.trim() }]); });
    $$('[data-sren]', $('#aj-setores')).forEach((b) => b.addEventListener('click', () => {
      const x = setoresLoja().find((y) => y.id === b.dataset.sren); const n = prompt('Novo nome do setor:', x.nome);
      if (n?.trim()) salvar(setoresLoja().map((y) => (y.id === x.id ? { ...y, nome: n.trim() } : y)));
    }));
    $$('[data-srm]', $('#aj-setores')).forEach((b) => b.addEventListener('click', async () => {
      const x = setoresLoja().find((y) => y.id === b.dataset.srm);
      if (await confirmar(`Remover o setor "${x.nome}"? Os produtos desse setor deixam de ir para a cozinha até você escolher outro setor neles.`, { sim: 'Remover', perigo: true })) salvar(setoresLoja().filter((y) => y.id !== x.id));
    }));
  };
  desenharSetores();
  const d = await api('impressoras');
  const nomeDestino = (id) => (id === 'caixa' ? 'Caixa (contas e cupons)' : nomeSetor(id));
  const ST = { pendente: ['amarelo', 'na fila'], enviando: ['amarelo', 'enviando'], impresso: ['verde', 'impresso'], erro: ['vermelho', 'erro'] };
  const online = (p) => p.ultimo_contato && Date.now() - new Date(p.ultimo_contato).getTime() < 60000;
  $('#aj-imps').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap"><h3 style="margin:0">Impressoras térmicas</h3>
      <button class="bt mini primario" id="aj-imp-nova">${ic('plus', 'ic-p')} Nova impressora</button></div>
    ${d.impressoras.length ? `<div class="rolagem-x"><table class="tabela"><tr><th>Nome</th><th>Setor</th><th>Endereço</th><th>Bobina</th><th></th></tr>
      ${d.impressoras.map((i) => `<tr><td>${esc(i.nome)}</td><td>${esc(nomeDestino(i.setor))}</td><td class="num">${esc(i.endereco)}${/^[\d.]+$/.test(i.endereco) ? `:${i.porta}` : ''}</td>
        <td>${i.colunas <= 32 ? '58 mm' : '80 mm'}</td>
        <td class="direita" style="white-space:nowrap"><button class="bt mini" data-itest="${i.id}">Testar</button> <button class="bt mini" data-ied="${i.id}">Editar</button> <button class="bt mini fantasma" data-irm="${i.id}" title="Remover">${ic('trash-2', 'ic-p')}</button></td></tr>`).join('')}</table></div>`
      : '<p class="suave pequeno">Nenhuma impressora cadastrada. Sem impressora, a impressão sai pela janela de impressão do navegador.</p>'}
    ${S.instalacao === 'nuvem' ? `<h3 style="margin-top:1.2rem">Ponte de impressão</h3>
      <p class="dica" style="margin-top:-.3rem">Como o VendAI roda na nuvem, um programinha no computador do estabelecimento recebe os pedidos e manda para as térmicas da rede. Só precisa estar ligado.</p>
      ${d.pontes.length ? d.pontes.map((p) => `<div class="linha" style="align-items:center;margin-bottom:.4rem"><span><span class="etiqueta ${online(p) ? 'verde' : 'vermelho'}">${online(p) ? 'conectada' : 'desconectada'}</span> ${esc(p.nome)}
        <span class="suave pequeno">${p.ultimo_contato ? 'último contato ' + dataHora(p.ultimo_contato) : 'nunca conectou'}</span></span>
        ${dono() ? `<button class="bt mini fantasma" data-prm="${p.id}" style="flex:0 0 auto">Desligar</button>` : ''}</div>`).join('') : ''}
      ${dono() ? '<button class="bt mini" id="aj-ponte-nova">Gerar acesso para a ponte</button>' : ''}`
    : '<p class="dica" style="margin-top:.8rem">Instalação local: este servidor imprime direto nas impressoras da rede.</p>'}
    ${d.fila.length ? `<h3 style="margin-top:1.2rem">Últimas impressões</h3><div class="rolagem-x"><table class="tabela">${d.fila.map((f) => `<tr>
      <td>${hora(f.criado_em)}</td><td>${{ producao: 'Produção', conta: 'Pré-conta', cupom: 'Cupom', teste: 'Teste' }[f.tipo] || f.tipo}${f.venda_id ? ` #${f.venda_id}` : ''}</td><td>${esc(f.impressora)}</td>
      <td><span class="etiqueta ${ST[f.status]?.[0] || ''}">${ST[f.status]?.[1] || f.status}</span>${f.erro && f.status !== 'impresso' ? `<br><span class="pequeno suave">${esc(f.erro)}</span>` : ''}</td>
      <td class="direita"><button class="bt mini" data-reimp="${f.id}">Reimprimir</button></td></tr>`).join('')}</table></div>` : ''}`;
  $('#aj-imp-nova').addEventListener('click', () => modalImpressora(null, cartaoImpressao));
  $$('[data-ied]', $('#aj-imps')).forEach((b) => b.addEventListener('click', () => modalImpressora(d.impressoras.find((i) => i.id === Number(b.dataset.ied)), cartaoImpressao)));
  $$('[data-itest]', $('#aj-imps')).forEach((b) => b.addEventListener('click', async () => {
    try { await api(`impressoras/${b.dataset.itest}/teste`, { metodo: 'POST', corpo: {} }); toast('Teste enviado. Confira a impressora.', 'ok'); setTimeout(() => cartaoImpressao().catch(() => {}), 3500); }
    catch (err) { toast(err.message, 'erro'); }
  }));
  $$('[data-irm]', $('#aj-imps')).forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Remover esta impressora?', { sim: 'Remover', perigo: true }))) return;
    try { await api(`impressoras/${b.dataset.irm}`, { metodo: 'DELETE' }); cartaoImpressao(); } catch (err) { toast(err.message, 'erro'); }
  }));
  $$('[data-reimp]', $('#aj-imps')).forEach((b) => b.addEventListener('click', async () => {
    try { await api(`impressao/fila/${b.dataset.reimp}/reimprimir`, { metodo: 'POST', corpo: {} }); toast('Enviado de novo.', 'ok'); setTimeout(() => cartaoImpressao().catch(() => {}), 3500); }
    catch (err) { toast(err.message, 'erro'); }
  }));
  $$('[data-prm]', $('#aj-imps')).forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Desligar esta ponte? O computador dela para de imprimir até receber um acesso novo.', { sim: 'Desligar', perigo: true }))) return;
    try { await api(`pontes/${b.dataset.prm}`, { metodo: 'DELETE' }); cartaoImpressao(); } catch (err) { toast(err.message, 'erro'); }
  }));
  $('#aj-ponte-nova')?.addEventListener('click', async () => {
    const nome = prompt('Nome do computador (ex.: Notebook do caixa):', 'Computador do caixa'); if (nome === null) return;
    try {
      const { token } = await api('pontes', { metodo: 'POST', corpo: { nome } });
      modal({
        titulo: 'Acesso da ponte de impressão', largo: true,
        corpo: `<p>Copie o conteúdo abaixo para o arquivo <strong>ponte.env</strong> na pasta do VendAI, no computador do estabelecimento. <strong>Ele aparece só agora</strong> e funciona como uma senha: não envie por grupo nem deixe à vista.</p>
          <textarea class="entrada" id="pt-txt" readonly rows="3" style="font-family:monospace;font-size:.85rem">VENDAI_SERVIDOR=${location.origin}
VENDAI_PONTE_TOKEN=${token}</textarea>
          <p class="dica">Depois rode o atalho <strong>iniciar-ponte</strong>. Em "Setores e impressoras" a ponte aparece como conectada.</p>`,
        botoes: [{ texto: 'Copiar', acao: async (m) => { try { await navigator.clipboard.writeText($('#pt-txt', m).value); toast('Copiado.', 'ok'); } catch { $('#pt-txt', m).select(); } return false; } }, { texto: 'Pronto', classe: 'primario', acao: () => { cartaoImpressao(); } }],
      });
    } catch (err) { toast(err.message, 'erro'); }
  });
}

function modalImpressora(imp, depois) {
  const i = imp || { nome: '', setor: setoresLoja()[0]?.id, endereco: '', porta: 9100, colunas: 48, acentos: 1, vias: 1 };
  modal({
    titulo: imp ? `Editar ${imp.nome}` : 'Nova impressora térmica',
    corpo: `<form id="fimp">
      <div class="linha"><label class="campo"><span>Nome</span><input class="entrada" name="nome" value="${esc(i.nome)}" maxlength="40" placeholder="Ex.: Cozinha" required autofocus></label>
        <label class="campo"><span>O que ela imprime</span><select class="entrada" name="setor">
          ${setoresLoja().map((x) => `<option value="${esc(x.id)}" ${i.setor === x.id ? 'selected' : ''}>Pedidos da ${esc(x.nome)}</option>`).join('')}
          <option value="caixa" ${i.setor === 'caixa' ? 'selected' : ''}>Caixa: pré-contas e cupons</option></select></label></div>
      <div class="linha"><label class="campo" style="flex:3"><span>IP da impressora ou caminho</span><input class="entrada" name="endereco" value="${esc(i.endereco)}" placeholder="192.168.0.50" required>
          <div class="dica">Impressora de rede: o IP dela. Impressora USB no Windows: compartilhe e use \\\\localhost\\NomeDoCompartilhamento.</div></label>
        <label class="campo" style="flex:1"><span>Porta</span><input class="entrada" name="porta" inputmode="numeric" value="${i.porta}"></label></div>
      <div class="linha"><label class="campo"><span>Bobina</span><select class="entrada" name="colunas"><option value="48" ${i.colunas > 32 ? 'selected' : ''}>80 mm</option><option value="32" ${i.colunas <= 32 ? 'selected' : ''}>58 mm</option></select></label>
        <label class="campo"><span>Vias</span><select class="entrada" name="vias">${[1, 2, 3].map((n) => `<option ${i.vias === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" name="acentos" ${i.acentos ? 'checked' : ''}> Imprimir acentos (desmarque se saírem caracteres estranhos)</label></form>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Salvar', classe: 'primario', acao: async (m) => {
      const f = $('#fimp', m);
      const corpo = { nome: f.nome.value, setor: f.setor.value, endereco: f.endereco.value.trim(), porta: Number(f.porta.value) || 9100,
        colunas: Number(f.colunas.value), vias: Number(f.vias.value), acentos: f.acentos.checked };
      await api(imp ? `impressoras/${imp.id}` : 'impressoras', { metodo: imp ? 'PUT' : 'POST', corpo });
      toast('Impressora salva. Use "Testar" para conferir.', 'ok'); depois();
    } }],
  });
}

function modalUsuario(u, depois) {
  const novo = !u;
  modal({
    titulo: novo ? 'Novo usuário' : `Editar ${u.nome}`,
    corpo: `<form id="fu">
      <label class="campo"><span>Nome</span><input class="entrada" name="nome" value="${esc(u?.nome || '')}" required autofocus></label>
      ${novo ? '<label class="campo"><span>E-mail (login)</span><input class="entrada" type="email" name="email" required></label>' : ''}
      <label class="campo"><span>Papel</span><select class="entrada" name="papel">${['garcom', 'caixa', 'gerente', 'dono'].map((p) => `<option ${(u?.papel || 'caixa') === p ? 'selected' : ''} value="${p}">${PAPEL_NOME[p]}</option>`).join('')}</select></label>
      <div class="linha"><label class="campo"><span>${novo ? 'Senha' : 'Nova senha (opcional)'}</span><input class="entrada" type="password" name="senha" minlength="8" ${novo ? 'required' : ''} autocomplete="new-password"></label>
        <label class="campo"><span>${novo ? 'PIN (4 a 6 números)' : 'Novo PIN (opcional)'}</span><input class="entrada" type="password" name="pin" inputmode="numeric" maxlength="6" ${novo ? 'required' : ''} autocomplete="off"></label></div>
      ${novo ? '' : `<label class="check"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Usuário ativo</label>`}
      <p class="dica">Passe a senha e o PIN para a pessoa pessoalmente. Ela pode trocar depois em Ajustes › Minha conta.</p></form>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Salvar', classe: 'primario', acao: async (m) => {
      const f = $('#fu', m);
      const corpo = { nome: f.nome.value, papel: f.papel.value, senha: f.senha.value || undefined, pin: f.pin.value || undefined };
      if (novo) corpo.email = f.email.value; else corpo.ativo = f.ativo.checked;
      await api(novo ? 'usuarios' : `usuarios/${u.id}`, { metodo: novo ? 'POST' : 'PUT', corpo });
      toast('Usuário salvo.', 'ok'); depois();
    } }],
  });
}

// ============================================================ PLATAFORMA (administrador TAK Dev)
async function telaPlataforma(tela) {
  tela.innerHTML = `<div class="cabecalho-tela"><h2>Plataforma VendAI</h2></div>
    <div class="cartao"><h3>${ic('mail')} Convidar uma loja</h3>
      <p class="suave">Só quem tem convite consegue criar uma loja. O link vale por 7 dias e serve para uma única loja.</p>
      <form id="f-conv" class="linha" style="align-items:flex-end"><label class="campo" style="flex:3;margin:0"><span>Para quem é (opcional)</span><input class="entrada" name="nota" maxlength="120" placeholder="Ex.: Mercado do João — Coxim"></label>
        <button class="bt primario" style="flex:0 0 auto">Gerar convite</button></form>
      <div id="conv-novo"></div></div>
    <div class="cartao"><h3>${ic('inbox')} Convites</h3><div class="rolagem-x" id="conv-lista">${esqueleto()}</div></div>
    <div class="cartao"><h3>${ic('store')} Lojas</h3><div class="rolagem-x" id="lojas-lista">${esqueleto()}</div></div>`;
  const carregar = async () => {
    const [{ convites }, { lojas }] = await Promise.all([api('admin/convites'), api('admin/lojas')]);
    const agora = new Date().toISOString();
    $('#conv-lista').innerHTML = convites.length ? `<table class="tabela"><tr><th>Para</th><th>Criado</th><th>Situação</th><th></th></tr>${convites.map((c) => {
      const st = c.usado_em ? `<span class="etiqueta verde">usado</span> ${c.slug ? `<a href="/${esc(c.slug)}" target="_blank">${esc(c.loja)}</a>` : ''}`
        : c.cancelado ? '<span class="etiqueta">cancelado</span>' : c.expira_em < agora ? '<span class="etiqueta vermelho">vencido</span>'
        : `<span class="etiqueta amarelo">aguardando</span> <span class="suave pequeno">até ${dataHora(c.expira_em)}</span>`;
      return `<tr><td>${esc(c.nota || '—')}</td><td>${dataHora(c.criado_em)}</td><td>${st}</td>
        <td class="direita">${!c.usado_em && !c.cancelado && c.expira_em >= agora ? `<button class="bt mini perigo" data-cancelar="${c.id}">Cancelar</button>` : ''}</td></tr>`;
    }).join('')}</table>` : `<div class="vazio-mini"><span class="circ">${ic('mail')}</span>Nenhum convite ainda.</div>`;
    $$('[data-cancelar]', $('#conv-lista')).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmar('Cancelar este convite? O link deixa de funcionar.', { sim: 'Cancelar convite', perigo: true }))) return;
      await api(`admin/convites/${b.dataset.cancelar}`, { metodo: 'DELETE', corpo: {} }); carregar();
    }));
    $('#lojas-lista').innerHTML = `<table class="tabela"><tr><th>Loja</th><th>Segmento</th><th>Criada</th><th class="direita">Usuários</th><th class="direita">Produtos</th><th class="direita">Vendas</th><th>Última venda</th></tr>
      ${lojas.map((l) => `<tr><td><a href="/${esc(l.slug)}" target="_blank">${esc(l.nome)}</a><br><span class="suave pequeno">${esc(l.cidade || '')}</span></td><td>${esc(l.segmento)}</td>
        <td>${dataHora(l.criado_em)}</td><td class="direita">${l.usuarios}</td><td class="direita">${l.produtos}</td><td class="direita">${l.vendas}</td><td>${l.ultima_venda ? dataHora(l.ultima_venda) : '—'}</td></tr>`).join('')}</table>`;
  };
  $('#f-conv').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const nota = e.target.nota.value.trim();
      const r = await api('admin/convites', { metodo: 'POST', corpo: { nota } });
      const msg = `Olá! Aqui está seu convite para criar sua loja no VendAI (controle de vendas, estoque e loja online). O link vale até ${dataHora(r.expira_em)}:\n${r.link}`;
      $('#conv-novo').innerHTML = `<div class="aviso ok" style="margin-top:1rem"><strong>Convite criado.</strong> Copie agora: o link não aparece de novo.
        <div class="linha" style="margin-top:.6rem;align-items:center"><input class="entrada" readonly value="${esc(r.link)}" id="conv-link" style="flex:3">
        <button type="button" class="bt" id="conv-copiar" style="flex:0 0 auto">Copiar</button>
        <a class="bt verde" style="flex:0 0 auto" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar no WhatsApp</a></div></div>`;
      $('#conv-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.link); toast('Link copiado!', 'ok'); } catch { $('#conv-link').select(); } });
      e.target.reset(); carregar();
    } catch (err) { toast(err.message, 'erro'); }
  });
  carregar().catch((e) => toast(e.message, 'erro'));
}

iniciar();
