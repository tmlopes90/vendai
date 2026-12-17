// Relatórios de vendas. As datas ficam em UTC no banco; aqui convertemos para o fuso da loja.

import { r2 } from './util.js';

const DIA = 86400000;

// Retorna { ini, fim } em ISO UTC para o período pedido, no fuso da loja (minutos, ex.: -240).
export function periodo(nome, fusoMin, de, ate) {
  const off = fusoMin * 60000;
  const agoraLocal = new Date(Date.now() + off);
  const meiaNoite = Date.UTC(agoraLocal.getUTCFullYear(), agoraLocal.getUTCMonth(), agoraLocal.getUTCDate()) - off;
  const fimHoje = meiaNoite + DIA;
  const d = /^\d{4}-\d{2}-\d{2}$/;
  if (nome === 'custom' && d.test(de || '') && d.test(ate || '')) {
    const i = Date.parse(de + 'T00:00:00Z') - off;
    const f = Date.parse(ate + 'T00:00:00Z') - off + DIA;
    if (f > i && f - i <= 400 * DIA) return { ini: new Date(i).toISOString(), fim: new Date(f).toISOString(), dias: Math.round((f - i) / DIA) };
  }
  const y = agoraLocal.getUTCFullYear();
  const m = agoraLocal.getUTCMonth();
  let ini = meiaNoite;
  let fim = fimHoje;
  switch (nome) {
    case 'ontem': ini = meiaNoite - DIA; fim = meiaNoite; break;
    case '7d': ini = meiaNoite - 6 * DIA; break;
    case '30d': ini = meiaNoite - 29 * DIA; break;
    case 'mes': ini = Date.UTC(y, m, 1) - off; break;
    case 'mes_anterior': ini = Date.UTC(y, m - 1, 1) - off; fim = Date.UTC(y, m, 1) - off; break;
    default: break; // hoje
  }
  return { ini: new Date(ini).toISOString(), fim: new Date(fim).toISOString(), dias: Math.round((fim - ini) / DIA) };
}

const modFuso = (fusoMin) => `${fusoMin >= 0 ? '+' : ''}${fusoMin} minutes`;

export async function relatorioVendas(db, lojaId, ini, fim, fusoMin, { limiteTop = 10 } = {}) {
  const mod = modFuso(fusoMin);
  const base = `FROM vendas WHERE loja_id = ? AND status = 'concluida' AND concluido_em >= ? AND concluido_em < ?`;
  const [resumo, porDia, porForma, porOrigem, porHora, top, cancel] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS vendas, COALESCE(SUM(total),0) AS faturamento, COALESCE(SUM(custo_total),0) AS custo,
                COALESCE(SUM(desconto),0) AS descontos ${base}`).bind(lojaId, ini, fim),
    db.prepare(`SELECT date(concluido_em, ?) AS dia, COUNT(*) AS vendas, SUM(total) AS faturamento ${base}
                GROUP BY dia ORDER BY dia`).bind(mod, lojaId, ini, fim),
    db.prepare(`SELECT p.forma, COUNT(DISTINCT p.venda_id) AS vendas, SUM(p.valor) AS total
                FROM venda_pagamentos p JOIN vendas v ON v.id = p.venda_id
                WHERE v.loja_id = ? AND v.status = 'concluida' AND v.concluido_em >= ? AND v.concluido_em < ?
                GROUP BY p.forma ORDER BY total DESC`).bind(lojaId, ini, fim),
    db.prepare(`SELECT origem, COUNT(*) AS vendas, SUM(total) AS total ${base} GROUP BY origem`).bind(lojaId, ini, fim),
    db.prepare(`SELECT CAST(strftime('%H', concluido_em, ?) AS INTEGER) AS hora, COUNT(*) AS vendas, SUM(total) AS total ${base}
                GROUP BY hora ORDER BY hora`).bind(mod, lojaId, ini, fim),
    db.prepare(`SELECT i.produto_id, i.nome, i.unidade, SUM(i.quantidade) AS quantidade, SUM(i.total) AS total,
                SUM(i.quantidade * i.custo_unit) AS custo
                FROM venda_itens i JOIN vendas v ON v.id = i.venda_id
                WHERE v.loja_id = ? AND v.status = 'concluida' AND v.concluido_em >= ? AND v.concluido_em < ? AND i.cancelado = 0
                GROUP BY i.produto_id, i.nome, i.unidade ORDER BY total DESC LIMIT ?`).bind(lojaId, ini, fim, limiteTop),
    db.prepare(`SELECT COUNT(*) AS canceladas, COALESCE(SUM(total),0) AS total FROM vendas
                WHERE loja_id = ? AND status = 'cancelada' AND cancelado_em >= ? AND cancelado_em < ?`).bind(lojaId, ini, fim),
  ]);
  const r = resumo.results[0] || {};
  const fat = r2(r.faturamento || 0);
  return {
    vendas: r.vendas || 0,
    faturamento: fat,
    custo: r2(r.custo || 0),
    lucro_bruto: r2(fat - (r.custo || 0)),
    descontos: r2(r.descontos || 0),
    ticket_medio: r.vendas ? r2(fat / r.vendas) : 0,
    por_dia: porDia.results.map((x) => ({ ...x, faturamento: r2(x.faturamento) })),
    por_forma: porForma.results.map((x) => ({ ...x, total: r2(x.total) })),
    por_origem: porOrigem.results.map((x) => ({ ...x, total: r2(x.total) })),
    por_hora: porHora.results.map((x) => ({ ...x, total: r2(x.total) })),
    top_produtos: top.results.map((x) => ({ ...x, total: r2(x.total), custo: r2(x.custo), quantidade: Math.round(x.quantidade * 1000) / 1000 })),
    canceladas: cancel.results[0]?.canceladas || 0,
    valor_cancelado: r2(cancel.results[0]?.total || 0),
  };
}

export async function estoqueBaixo(db, lojaId, limite = 50) {
  const r = await db.prepare(
    `SELECT id, nome, unidade, estoque, estoque_minimo FROM produtos
     WHERE loja_id = ? AND ativo = 1 AND controla_estoque = 1 AND estoque <= estoque_minimo
     ORDER BY (estoque - estoque_minimo) ASC LIMIT ?`
  ).bind(lojaId, limite).all();
  return r.results;
}

// Produtos com estoque e sem nenhuma venda desde "desde".
export async function produtosParados(db, lojaId, desde, limite = 30) {
  const r = await db.prepare(
    `SELECT p.id, p.nome, p.unidade, p.estoque, p.preco, p.custo,
       (SELECT MAX(v.concluido_em) FROM venda_itens i JOIN vendas v ON v.id = i.venda_id
         WHERE i.produto_id = p.id AND v.status = 'concluida') AS ultima_venda
     FROM produtos p
     WHERE p.loja_id = ? AND p.ativo = 1 AND p.controla_estoque = 1 AND p.estoque > 0
       AND NOT EXISTS (SELECT 1 FROM venda_itens i JOIN vendas v ON v.id = i.venda_id
                       WHERE i.produto_id = p.id AND v.status = 'concluida' AND v.concluido_em >= ?)
     ORDER BY p.estoque * p.custo DESC, p.estoque DESC LIMIT ?`
  ).bind(lojaId, desde, limite).all();
  return r.results;
}
