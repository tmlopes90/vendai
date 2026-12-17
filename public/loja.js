/* VendAI — loja pública (cardápio / catálogo online do lojista). */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const n3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const lerNum = (v) => { let t = String(v ?? '').replace(/\s|R\$/g, ''); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const n = Number(t); return t && Number.isFinite(n) ? n : NaN; };
const FRAC = new Set(['kg', 'g', 'l', 'ml', 'm', 'm2', 'm3', 'mil']);
const SIGLA = { un: 'un', kg: 'kg', g: 'g', l: 'L', ml: 'ml', m: 'm', m2: 'm²', m3: 'm³', cx: 'cx', fd: 'fardo', sc: 'saco', pc: 'pç', par: 'par', dz: 'dz', mil: 'milheiro', porcao: 'porção' };
const fmtQtd = (q, u) => `${Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${SIGLA[u] || u}`;
const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Cartão de débito', credito: 'Cartão de crédito' };

const slug = location.pathname.split('/').filter(Boolean)[0] || '';
const L = { loja: null, categorias: [], produtos: [], carrinho: [], cat: null, busca: '' };
const chaveCarrinho = () => `vendai_carrinho_${slug}`;

function toast(msg, tipo = '') {
  const el = document.createElement('div'); el.className = `toast ${tipo}`; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 4000);
}

function modal({ titulo, corpo, botoes = [], aoAbrir }) {
  fechar();
  const f = document.createElement('div');
  f.className = 'fundo-modal'; f.id = 'modal';
  f.innerHTML = `<div class="modal"><header><h3>${esc(titulo)}</h3><button class="bt fantasma mini" data-fechar>✕</button></header>
    <div class="corpo">${corpo}</div>${botoes.length ? `<footer>${botoes.map((b, i) => `<button class="bt ${b.classe || ''}" data-b="${i}">${b.texto}</button>`).join('')}</footer>` : ''}</div>`;
  document.body.appendChild(f);
  f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-fechar]')) fechar(); });
  botoes.forEach((b, i) => $(`[data-b="${i}"]`, f).addEventListener('click', async (e) => {
    if (!b.acao) return fechar();
    e.currentTarget.disabled = true;
    try { if ((await b.acao(f)) !== false) fechar(); } catch (err) { toast(err.message, 'erro'); }
    finally { const el = $(`[data-b="${i}"]`, f); if (el) el.disabled = false; }
  }));
  if (aoAbrir) aoAbrir(f);
  return f;
}
const fechar = () => $('#modal')?.remove();

async function iniciar() {
  try {
    const r = await fetch(`/api/publico/${encodeURIComponent(slug)}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || 'Loja não encontrada.');
    Object.assign(L, { loja: d.loja, categorias: d.categorias, produtos: d.produtos });
  } catch (e) {
    $('#loja').innerHTML = `<div class="vazio" style="padding-top:25vh"><span class="ic">🏪</span><h2>${esc(e.message)}</h2><p>Confira o endereço digitado.</p></div>`;
    return;
  }
  const salvo = JSON.parse(localStorage.getItem(chaveCarrinho()) || '[]');
  L.carrinho = salvo.filter((i) => L.produtos.some((p) => p.id === i.produto_id && p.disponivel));
  document.title = `${L.loja.nome} · Peça online`;
  document.body.style.setProperty('--cor', L.loja.cor || '#ff6b1a');
  $('meta[name=theme-color]').content = L.loja.cor || '#ff6b1a';
  desenhar();
}

function salvarCarrinho() { localStorage.setItem(chaveCarrinho(), JSON.stringify(L.carrinho)); }
const iconeCat = (id) => L.categorias.find((c) => c.id === id)?.icone || '🛍️';
const precoItem = (p, adic) => n2(p.preco + adic.reduce((s, i) => s + (p.adicionais[i]?.preco || 0), 0));
const subtotal = () => n2(L.carrinho.reduce((s, i) => { const p = L.produtos.find((x) => x.id === i.produto_id); return s + (p ? precoItem(p, i.adicionais) * i.quantidade : 0); }, 0));

function desenhar() {
  const l = L.loja;
  const palavras = l.nome.split(/\s+/).filter((x) => x.length > 2);
  const iniciais = (palavras.length ? palavras : [l.nome]).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  $('#loja').innerHTML = `
    <header class="loja-topo"><div class="dentro">
      <div class="loja-logo" style="${l.logo ? `background-image:url('${esc(l.logo)}');border-color:#fff` : ''}">${l.logo ? '' : esc(iniciais)}</div>
      <div><h1>${esc(l.nome)}</h1>
        <div class="info">${[l.horario, l.endereco, l.cidade].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="info">${l.faz_entrega ? `🛵 Entrega${l.taxa_entrega ? ' ' + brl(l.taxa_entrega) : ' grátis'}` : ''}${l.faz_entrega && l.faz_retirada ? ' · ' : ''}${l.faz_retirada ? '🏪 Retirada' : ''}${l.pedido_minimo ? ` · Pedido mínimo ${brl(l.pedido_minimo)}` : ''}</div></div>
    </div></header>
    <div class="loja-corpo">
      ${!l.aceita_pedidos ? '<div class="fechada">🕒 A loja não está recebendo pedidos online agora. Você pode ver o catálogo normalmente.</div>' : ''}
      <div class="loja-barra" style="margin-top:${l.aceita_pedidos ? 0 : '1rem'}">
        <input class="entrada" id="busca" placeholder="Buscar produto…" value="${esc(L.busca)}">
        <div class="chips" id="chips"></div>
      </div>
      <div id="lista"></div>
      <div class="loja-rodape assinatura">Loja criada com <a href="/" title="VendAI"><img src="/img/vendai-logo.png" alt="VendAI" class="so-claro" style="height:20px;vertical-align:middle"><img src="/img/vendai-logo-escuro.png" alt="VendAI" class="so-escuro" style="height:20px;vertical-align:middle"></a> · uma solução <a href="https://takdev.com.br" target="_blank" rel="noopener" title="Conheça a TAK Dev" style="display:inline-flex;vertical-align:middle"><img src="/img/takdev-logo.png" alt="TAK Dev" class="logo-takdev so-claro"><img src="/img/takdev-logo-escuro.png" alt="TAK Dev" class="logo-takdev so-escuro"></a> · <button type="button" class="bt mini fantasma bt-tema" data-tema-bt></button></div>
    </div>
    <div class="barra-carrinho oculto" id="barra"><button class="bt grande" id="abrir-carrinho"></button></div>`;
  $('#busca').addEventListener('input', (e) => { L.busca = e.target.value; desenharLista(); });
  $('#abrir-carrinho').addEventListener('click', abrirCarrinho);
  desenharChips(); desenharLista(); desenharBarra();
}

function desenharChips() {
  const usadas = L.categorias.filter((c) => L.produtos.some((p) => p.categoria_id === c.id));
  $('#chips').innerHTML = `<button class="chip ${!L.cat ? 'ativo' : ''}" data-c="">Tudo</button>` +
    usadas.map((c) => `<button class="chip ${L.cat === c.id ? 'ativo' : ''}" data-c="${c.id}">${c.icone || ''} ${esc(c.nome)}</button>`).join('');
  $$('#chips .chip').forEach((b) => b.addEventListener('click', () => { L.cat = b.dataset.c ? Number(b.dataset.c) : null; desenharChips(); desenharLista(); }));
}

function desenharLista() {
  const t = L.busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrados = L.produtos.filter((p) => (!L.cat || p.categoria_id === L.cat) &&
    (!t || p.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(t)));
  if (!filtrados.length) { $('#lista').innerHTML = '<div class="vazio"><span class="ic">🔎</span>Nenhum produto encontrado.</div>'; return; }
  const grupos = [...L.categorias, { id: null, nome: 'Outros', icone: '🛍️' }]
    .map((c) => ({ c, itens: filtrados.filter((p) => (p.categoria_id ?? null) === c.id || (c.id === null && !L.categorias.some((x) => x.id === p.categoria_id))) }))
    .filter((g) => g.itens.length);
  $('#lista').innerHTML = grupos.map((g) => `<section class="secao-cat"><h2>${g.c.icone || ''} ${esc(g.c.nome)}</h2>
    ${g.itens.map((p) => {
      const noCarrinho = L.carrinho.filter((i) => i.produto_id === p.id).reduce((s, i) => s + i.quantidade, 0);
      return `<div class="item-loja ${p.disponivel ? '' : 'indisponivel'}" data-id="${p.id}">
        <div class="foto" style="${p.foto ? `background-image:url('${esc(p.foto)}')` : ''}">${p.foto ? '' : iconeCat(p.categoria_id)}</div>
        <div class="tx"><span class="nome">${esc(p.nome)}</span>${p.descricao ? `<span class="desc">${esc(p.descricao)}</span>` : ''}
          <span class="preco">${brl(p.preco)}${p.unidade !== 'un' ? `<span class="suave pequeno" style="font-weight:500"> / ${SIGLA[p.unidade] || p.unidade}</span>` : ''}
          ${p.disponivel ? '' : ' <span class="etiqueta">esgotado</span>'}</span></div>
        ${noCarrinho ? `<span class="qtd-no-carrinho">${FRAC.has(p.unidade) ? fmtQtd(noCarrinho, p.unidade) : noCarrinho}</span>` : ''}
      </div>`;
    }).join('')}</section>`).join('');
  $$('.item-loja').forEach((el) => el.addEventListener('click', () => {
    const p = L.produtos.find((x) => x.id === Number(el.dataset.id));
    if (p.disponivel) escolherProduto(p);
  }));
}

function escolherProduto(p) {
  const frac = FRAC.has(p.unidade);
  let q = frac ? 1 : 1;
  const passo = frac ? (p.unidade === 'g' || p.unidade === 'ml' ? 100 : 0.5) : 1;
  modal({
    titulo: p.nome,
    corpo: `${p.foto ? `<div style="height:190px;border-radius:14px;background:#f1f2f4 url('${esc(p.foto)}') center/cover;margin-bottom:.8rem"></div>` : ''}
      ${p.descricao ? `<p class="suave">${esc(p.descricao)}</p>` : ''}
      <p><strong>${brl(p.preco)}</strong> ${p.unidade !== 'un' ? `por ${SIGLA[p.unidade] || p.unidade}` : ''}</p>
      ${p.adicionais.length ? `<h3>Adicionais</h3>${p.adicionais.map((a, i) => `<label class="check"><input type="checkbox" value="${i}"> ${esc(a.nome)} <span class="suave">+ ${brl(a.preco)}</span></label>`).join('')}` : ''}
      <label class="campo"><span>Quantidade ${frac ? `(${SIGLA[p.unidade]})` : ''}</span>
        <div class="qtd" style="gap:.6rem"><button type="button" data-q="-">−</button><input class="entrada" id="q" inputmode="decimal" value="${String(q).replace('.', ',')}" style="max-width:120px;text-align:center"><button type="button" data-q="+">+</button></div>
        ${frac ? '<div class="dica">Pode usar casas decimais. Ex.: 1,5</div>' : ''}${p.maximo !== null ? `<div class="dica">Disponível: ${fmtQtd(p.maximo, p.unidade)}</div>` : ''}</label>
      <label class="campo"><span>Observação</span><input class="entrada" id="obs" maxlength="140" placeholder="Ex.: sem cebola, bem maduro…"></label>`,
    botoes: [{ texto: 'Adicionar', classe: 'primario grande bloco', acao: (m) => {
      const qtd = lerNum($('#q', m).value);
      if (!(qtd > 0)) { toast('Informe a quantidade.', 'erro'); return false; }
      const qtdOk = frac ? n3(qtd) : Math.round(qtd);
      if (p.maximo !== null && qtdOk > p.maximo) { toast(`Só temos ${fmtQtd(p.maximo, p.unidade)} disponível.`, 'erro'); return false; }
      const adic = $$('input[type=checkbox]:checked', m).map((c) => Number(c.value));
      L.carrinho.push({ produto_id: p.id, quantidade: qtdOk, adicionais: adic, observacao: $('#obs', m).value.trim() });
      salvarCarrinho(); desenharLista(); desenharBarra(); toast('Adicionado ao pedido ✓', 'ok');
    } }],
    aoAbrir: (m) => {
      const inp = $('#q', m);
      $$('[data-q]', m).forEach((b) => b.addEventListener('click', () => {
        const v = lerNum(inp.value) || 0; const nv = Math.max(passo, n3(v + (b.dataset.q === '+' ? passo : -passo)));
        inp.value = String(nv).replace('.', ',');
      }));
    },
  });
}

function desenharBarra() {
  const n = L.carrinho.length;
  $('#barra').classList.toggle('oculto', !n);
  $('#abrir-carrinho').innerHTML = `<span>🛍️ Ver pedido (${n} ${n === 1 ? 'item' : 'itens'})</span><span>${brl(subtotal())}</span>`;
}

function abrirCarrinho() {
  const l = L.loja;
  let entrega = l.faz_entrega;
  let forma = 'pix';
  const itensHtml = () => L.carrinho.map((i, idx) => {
    const p = L.produtos.find((x) => x.id === i.produto_id);
    const ad = i.adicionais.map((a) => p.adicionais[a]?.nome).filter(Boolean).join(', ');
    return `<div class="item-carrinho"><span class="n">${fmtQtd(i.quantidade, p.unidade)} · ${esc(p.nome)}</span><span class="t">${brl(precoItem(p, i.adicionais) * i.quantidade)}</span>
      ${ad || i.observacao ? `<span class="ad">${esc([ad, i.observacao].filter(Boolean).join(' · '))}</span>` : ''}
      <span></span><button class="bt fantasma mini" data-rm="${idx}">Remover</button></div>`;
  }).join('');
  const m = modal({
    titulo: 'Seu pedido',
    corpo: `<div id="itens">${itensHtml()}</div>
      ${l.aceita_pedidos ? `
      <h3 style="margin-top:1rem">Como quer receber?</h3>
      <div class="opcao-entrega">
        ${l.faz_entrega ? `<button type="button" class="forma ${entrega ? 'ativo' : ''}" data-e="1"><span class="ic">🛵</span>Entrega${l.taxa_entrega ? `<br><span class="suave pequeno">${brl(l.taxa_entrega)}</span>` : ''}</button>` : ''}
        ${l.faz_retirada ? `<button type="button" class="forma ${!entrega ? 'ativo' : ''}" data-e="0"><span class="ic">🏪</span>Retirar na loja</button>` : ''}
      </div>
      <form id="fc">
        <label class="campo"><span>Seu nome</span><input class="entrada" name="nome" required maxlength="80" autocomplete="name" value="${esc(localStorage.getItem('vendai_cliente_nome') || '')}"></label>
        <label class="campo"><span>WhatsApp / telefone com DDD</span><input class="entrada" name="telefone" required inputmode="tel" autocomplete="tel" value="${esc(localStorage.getItem('vendai_cliente_tel') || '')}"></label>
        <label class="campo" id="c-end"><span>Endereço de entrega</span><input class="entrada" name="endereco" maxlength="250" autocomplete="street-address" placeholder="Rua, número, bairro, referência" value="${esc(localStorage.getItem('vendai_cliente_end') || '')}"></label>
        <h3>Pagamento</h3>
        <div class="formas">${Object.entries(FORMAS).map(([k, n]) => `<button type="button" class="forma ${k === forma ? 'ativo' : ''}" data-f="${k}">${n}</button>`).join('')}</div>
        <label class="campo oculto" id="c-troco"><span>Troco para quanto? (opcional)</span><input class="entrada" name="troco" inputmode="decimal"></label>
        <label class="campo"><span>Observação do pedido</span><input class="entrada" name="obs" maxlength="300"></label>
      </form>
      <div class="totais"><div class="lin"><span>Produtos</span><span id="t-sub"></span></div><div class="lin" id="l-taxa"><span>Entrega</span><span id="t-taxa"></span></div>
        <div class="lin"><span class="total">Total</span><span class="total" id="t-tot"></span></div></div>
      <p class="dica">O pagamento é feito direto com a loja, na entrega ou na retirada.</p>` : '<div class="aviso">A loja não está recebendo pedidos online agora.</div>'}`,
    botoes: l.aceita_pedidos ? [{ texto: 'Continuar comprando' }, { texto: 'Enviar pedido', classe: 'primario grande', acao: (mm) => enviarPedido(mm, entrega, forma) }] : [{ texto: 'Fechar' }],
    aoAbrir: (mm) => {
      const atualizar = () => {
        $$('[data-e]', mm).forEach((b) => b.classList.toggle('ativo', (b.dataset.e === '1') === entrega));
        $$('[data-f]', mm).forEach((b) => b.classList.toggle('ativo', b.dataset.f === forma));
        $('#c-end', mm)?.classList.toggle('oculto', !entrega);
        $('#c-troco', mm)?.classList.toggle('oculto', forma !== 'dinheiro');
        const taxa = entrega ? l.taxa_entrega : 0;
        if ($('#t-sub', mm)) {
          $('#t-sub', mm).textContent = brl(subtotal());
          $('#t-taxa', mm).textContent = taxa ? brl(taxa) : 'grátis';
          $('#l-taxa', mm).classList.toggle('oculto', !entrega);
          $('#t-tot', mm).textContent = brl(subtotal() + taxa);
        }
      };
      mm.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) {
          L.carrinho.splice(Number(rm.dataset.rm), 1); salvarCarrinho(); desenharLista(); desenharBarra();
          if (!L.carrinho.length) { fechar(); return; }
          $('#itens', mm).innerHTML = itensHtml(); atualizar(); return;
        }
        const e1 = e.target.closest('[data-e]'); if (e1) { entrega = e1.dataset.e === '1'; atualizar(); }
        const f1 = e.target.closest('[data-f]'); if (f1) { forma = f1.dataset.f; atualizar(); }
      });
      atualizar();
    },
  });
  return m;
}

async function enviarPedido(m, entrega, forma) {
  const f = $('#fc', m);
  const nome = f.nome.value.trim(); const tel = f.telefone.value.replace(/\D/g, '');
  if (nome.length < 2) { toast('Informe seu nome.', 'erro'); return false; }
  if (tel.length < 10) { toast('Informe o telefone com DDD.', 'erro'); return false; }
  if (entrega && f.endereco.value.trim().length < 5) { toast('Informe o endereço de entrega.', 'erro'); return false; }
  localStorage.setItem('vendai_cliente_nome', nome); localStorage.setItem('vendai_cliente_tel', f.telefone.value);
  if (entrega) localStorage.setItem('vendai_cliente_end', f.endereco.value);
  const corpo = {
    cliente_nome: nome, cliente_telefone: tel, entrega, endereco: entrega ? f.endereco.value : '', forma_pagamento: forma,
    troco_para: forma === 'dinheiro' ? lerNum(f.troco.value) || null : null, observacao: f.obs.value, itens: L.carrinho,
  };
  const r = await fetch(`/api/publico/${encodeURIComponent(slug)}/pedido`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || 'Não foi possível enviar o pedido.');
  L.carrinho = []; salvarCarrinho(); desenharLista(); desenharBarra();
  const l = L.loja;
  const texto = [
    `*Pedido #${d.numero}* — ${l.nome}`,
    ...d.itens.map((i) => `• ${fmtQtd(i.quantidade, i.unidade)} ${i.nome}${i.adicionais.length ? ` (${i.adicionais.map((a) => a.nome).join(', ')})` : ''} — ${brl(i.total)}`),
    d.taxa_entrega ? `Entrega: ${brl(d.taxa_entrega)}` : '',
    `*Total: ${brl(d.total)}*`,
    `Pagamento: ${FORMAS[forma]}${d.troco ? ` (troco para ${brl(corpo.troco_para)})` : ''}`,
    entrega ? `Entregar em: ${corpo.endereco}` : 'Vou retirar na loja',
    `Nome: ${nome}`,
  ].filter(Boolean).join('\n');
  const wa = l.whatsapp ? `https://wa.me/55${l.whatsapp.replace(/^55/, '')}?text=${encodeURIComponent(texto)}` : null;
  setTimeout(() => modal({
    titulo: 'Pedido enviado! 🎉',
    corpo: `<div style="text-align:center"><div style="font-size:3rem">✅</div>
      <h2>Pedido nº ${d.numero}</h2><p>Total: <strong>${brl(d.total)}</strong></p>
      <p class="suave">A loja já recebeu seu pedido no sistema.${wa ? ' Se quiser, envie também pelo WhatsApp para agilizar:' : ''}</p>
      ${wa ? `<a class="bt verde grande bloco" href="${esc(wa)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>` : ''}</div>`,
    botoes: [{ texto: 'Fechar' }],
  }), 30);
}

// tema claro/escuro (botão no rodapé)
function aplicarTema(tema) {
  if (tema === 'escuro') document.documentElement.dataset.tema = 'escuro'; else delete document.documentElement.dataset.tema;
  try { localStorage.setItem('vendai_tema', tema); } catch { /* sem armazenamento */ }
  document.querySelectorAll('[data-tema-bt]').forEach((b) => { b.textContent = tema === 'escuro' ? '☀️ Tema claro' : '🌙 Tema escuro'; });
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tema-bt]')) aplicarTema(document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro');
});

iniciar().then(() => aplicarTema(document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro'));
