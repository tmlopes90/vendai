// Impressão em térmicas: monta os impressos (produção, conta, cupom) e controla a fila.
// Quem imprime de fato é o servidor local (servidor/impressao.mjs) ou a ponte de impressão
// instalada no computador da loja, quando o sistema está na nuvem. Este arquivo é portátil.

import { agora, jsonSeguro, txt, slugify } from './util.js';

export const SETORES_PADRAO = [{ id: 'cozinha', nome: 'Cozinha' }, { id: 'bar', nome: 'Bar' }];
export const SETOR_CAIXA = 'caixa';

export function setoresDaLoja(loja) {
  const l = jsonSeguro(loja?.setores, null);
  return Array.isArray(l) && l.length ? l : SETORES_PADRAO;
}

export function validarSetores(lista) {
  if (!Array.isArray(lista)) return null;
  const vistos = new Set();
  const out = [];
  for (const s of lista.slice(0, 12)) {
    const nome = txt(s?.nome, 30);
    if (!nome) continue;
    let id = s?.id && /^[a-z0-9-]{1,30}$/.test(s.id) ? s.id : slugify(nome).slice(0, 30);
    if (!id || id === SETOR_CAIXA) id = `setor-${out.length + 1}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    out.push({ id, nome });
  }
  return out;
}

const brl = (v) => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const qtd = (q, u) => {
  const n = Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return u === 'un' || u === 'porcao' || !u ? `${n}x` : `${n} ${u}`;
};
export function horaLocal(iso, fusoMin = -240) {
  const d = new Date(new Date(iso || Date.now()).getTime() + (fusoMin ?? -240) * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${d.toISOString().slice(11, 16)}`;
}
const nomesAdic = (a) => jsonSeguro(a, []).map((x) => x?.nome).filter(Boolean).join(', ');

export function tituloVenda(v) {
  if (v.origem === 'mesa') return v.comanda || 'Comanda';
  if (v.origem === 'online') return `Online #${v.id}${v.cliente_nome ? ' - ' + v.cliente_nome : ''}`;
  return `Balcão #${v.id}${v.cliente_nome ? ' - ' + v.cliente_nome : ''}`;
}

// via de produção: letra grande, sem preço
export function blocosProducao(loja, venda, itens, setorNome, quem) {
  const b = [
    { t: 'texto', v: setorNome.toUpperCase(), centro: true, negrito: true },
    { t: 'texto', v: tituloVenda(venda), grande: true, centro: true, negrito: true },
    { t: 'texto', v: `${horaLocal(null, loja.fuso_minutos)}${quem ? ' - ' + quem : ''}${venda.origem === 'online' ? (venda.entrega ? ' - ENTREGA' : ' - RETIRADA') : ''}`, centro: true },
    { t: 'linha' },
  ];
  for (const i of itens) {
    b.push({ t: 'texto', v: `${qtd(i.quantidade, i.unidade)} ${i.nome}`, grande: true, negrito: true });
    const ad = nomesAdic(i.adicionais);
    if (ad) b.push({ t: 'texto', v: `  + ${ad}` });
    if (i.observacao) b.push({ t: 'texto', v: `  >> ${i.observacao}`, negrito: true });
  }
  b.push({ t: 'linha' });
  return b;
}

// pré-conta (tipo 'conta') ou cupom de venda fechada (tipo 'cupom')
export function blocosConta(loja, venda, itens, { tipo = 'conta', pagamentos = [], taxaPct = 0 } = {}) {
  const b = [
    { t: 'texto', v: loja.nome, centro: true, negrito: true },
  ];
  if (loja.endereco || loja.cidade) b.push({ t: 'texto', v: [loja.endereco, loja.cidade].filter(Boolean).join(' - '), centro: true });
  b.push({ t: 'linha' });
  if (tipo === 'conta') b.push({ t: 'texto', v: 'PRÉ-CONTA', centro: true, negrito: true, grande: true });
  b.push({ t: 'texto', v: tituloVenda(venda), negrito: true });
  b.push({ t: 'texto', v: `${tipo === 'cupom' ? `Venda nº ${venda.id} - ` : ''}${horaLocal(tipo === 'cupom' ? venda.concluido_em : null, loja.fuso_minutos)}` });
  b.push({ t: 'linha' });
  for (const i of itens.filter((x) => !x.cancelado)) {
    b.push({ t: 'par', e: `${qtd(i.quantidade, i.unidade)} ${i.nome}`, d: brl(i.total) });
    const ad = nomesAdic(i.adicionais);
    if (ad) b.push({ t: 'texto', v: `  + ${ad}` });
  }
  b.push({ t: 'linha' });
  const subtotal = itens.filter((x) => !x.cancelado).reduce((s, i) => s + Number(i.total || 0), 0);
  b.push({ t: 'par', e: 'Subtotal', d: brl(subtotal) });
  if (venda.desconto) b.push({ t: 'par', e: 'Desconto', d: '- ' + brl(venda.desconto) });
  if (venda.taxa_entrega) b.push({ t: 'par', e: 'Entrega', d: brl(venda.taxa_entrega) });
  let total = Number(venda.total || 0);
  if (tipo === 'conta') {
    const serv = Math.round(subtotal * (taxaPct || 0)) / 100;
    if (serv) b.push({ t: 'par', e: `Serviço (${String(taxaPct).replace('.', ',')}%)`, d: brl(serv) });
    total = subtotal + serv;
  } else if (venda.taxa_servico) b.push({ t: 'par', e: 'Serviço', d: brl(venda.taxa_servico) });
  b.push({ t: 'par', e: 'TOTAL', d: brl(total), negrito: true });
  if (tipo === 'conta' && venda.pessoas > 1) b.push({ t: 'par', e: `Por pessoa (${venda.pessoas})`, d: brl(total / venda.pessoas) });
  const NOMES = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', outro: 'Outro' };
  for (const p of pagamentos) b.push({ t: 'par', e: NOMES[p.forma] || p.forma, d: brl(p.recebido ?? p.valor) });
  if (tipo === 'cupom' && venda.troco) b.push({ t: 'par', e: 'Troco', d: brl(venda.troco) });
  b.push({ t: 'linha' });
  if (tipo === 'conta') b.push({ t: 'texto', v: 'Confira antes de pagar', centro: true });
  b.push({ t: 'texto', v: 'NÃO É DOCUMENTO FISCAL', centro: true });
  b.push({ t: 'texto', v: 'VendAI - vendai.takdev.com.br', centro: true });
  return b;
}

export function blocosTeste(loja, imp) {
  return [
    { t: 'texto', v: 'VendAI', grande: true, centro: true, negrito: true },
    { t: 'texto', v: 'Teste de impressão', centro: true },
    { t: 'linha' },
    { t: 'par', e: 'Loja', d: loja.nome },
    { t: 'par', e: 'Impressora', d: imp.nome },
    { t: 'par', e: 'Setor', d: imp.setor },
    { t: 'par', e: 'Largura', d: `${imp.colunas} colunas` },
    { t: 'texto', v: 'Acentos: ação, pão, café, avó, você, maçã' },
    { t: 'linha' },
    { t: 'texto', v: horaLocal(null, loja.fuso_minutos), centro: true },
  ];
}

// ---------------------------------------------------------------- fila

export async function impressorasDoSetor(db, lojaId, setor) {
  return (await db.prepare('SELECT * FROM impressoras WHERE loja_id = ? AND setor = ? AND ativo = 1').bind(lojaId, setor).all()).results || [];
}

export function comandoEnfileirar(db, lojaId, impressoraId, tipo, vendaId, blocos, t = agora()) {
  return db.prepare(
    `INSERT INTO impressao_fila (loja_id, impressora_id, tipo, venda_id, conteudo, criado_em) VALUES (?,?,?,?,?,?)`
  ).bind(lojaId, impressoraId, tipo, vendaId || null, JSON.stringify(blocos), t);
}

// cria as vias de produção de uma venda para os itens enviados agora (linhas com setor)
export async function enfileirarProducao(db, loja, vendaId, linhas, quem) {
  const comSetor = linhas.filter((l) => l.setor);
  if (!comSetor.length) return 0;
  const venda = await db.prepare('SELECT id, origem, comanda, cliente_nome, entrega FROM vendas WHERE id = ?').bind(vendaId).first();
  if (!venda) return 0;
  const setores = setoresDaLoja(loja);
  const cmds = [];
  const porSetor = new Map();
  for (const l of comSetor) { if (!porSetor.has(l.setor)) porSetor.set(l.setor, []); porSetor.get(l.setor).push(l); }
  for (const [setor, itens] of porSetor) {
    const imps = await impressorasDoSetor(db, loja.id, setor);
    const nome = setores.find((s) => s.id === setor)?.nome || setor;
    for (const imp of imps) cmds.push(comandoEnfileirar(db, loja.id, imp.id, 'producao', vendaId, blocosProducao(loja, venda, itens, nome, quem)));
  }
  if (cmds.length) await db.batch(cmds);
  return cmds.length;
}

// pega trabalhos pendentes (lojaId nulo = todas as lojas deste servidor) e marca como "enviando"
export async function reivindicar(db, lojaId = null, limite = 10) {
  const t = agora();
  const velho = new Date(Date.now() - 60000).toISOString();
  const lista = (await db.prepare(
    `SELECT f.id, f.loja_id, f.tipo, f.conteudo, f.tentativas, i.nome AS impressora, i.endereco, i.porta, i.colunas, i.acentos, i.vias
     FROM impressao_fila f JOIN impressoras i ON i.id = f.impressora_id
     WHERE ((f.status = 'pendente' AND (f.tentativas = 0 OR f.tentado_em < ?)) OR (f.status = 'enviando' AND f.tentado_em < ?))
       ${lojaId ? 'AND f.loja_id = ?' : ''}
       AND f.criado_em > ?
     ORDER BY f.id LIMIT ?`
  ).bind(new Date(Date.now() - 15000).toISOString(), velho, ...(lojaId ? [lojaId] : []), new Date(Date.now() - 6 * 3600000).toISOString(), limite).all()).results || [];
  const meus = [];
  for (const j of lista) {
    const r = await db.prepare(
      `UPDATE impressao_fila SET status = 'enviando', tentado_em = ?, tentativas = tentativas + 1
       WHERE id = ? AND status IN ('pendente', 'enviando')`
    ).bind(t, j.id).run();
    if (r.meta?.changes) meus.push({ ...j, conteudo: jsonSeguro(j.conteudo, []), acentos: !!j.acentos });
  }
  return meus;
}

export async function concluir(db, id, ok, mensagem, lojaId = null) {
  const j = await db.prepare(`SELECT id, tentativas FROM impressao_fila WHERE id = ? ${lojaId ? 'AND loja_id = ?' : ''}`)
    .bind(id, ...(lojaId ? [lojaId] : [])).first();
  if (!j) return false;
  if (ok) {
    await db.prepare("UPDATE impressao_fila SET status = 'impresso', impresso_em = ?, erro = NULL WHERE id = ?").bind(agora(), id).run();
  } else {
    // tenta de novo até 5 vezes; depois fica como erro para reimprimir manualmente
    await db.prepare('UPDATE impressao_fila SET status = ?, erro = ? WHERE id = ?')
      .bind(j.tentativas >= 5 ? 'erro' : 'pendente', txt(mensagem, 200) || 'Falha ao imprimir', id).run();
  }
  return true;
}
