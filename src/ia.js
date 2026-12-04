// Assistente de IA do Vendaí (o "AI" do nome).
// Monta um resumo dos números da loja e pergunta ao Claude (API da Anthropic).
// A chave fica só na variável ANTHROPIC_API_KEY do Cloudflare (nunca no código).

import { periodo, relatorioVendas, estoqueBaixo, produtosParados } from './relatorios.js';
import { erro, agora, txt } from './util.js';

const MODELO_PADRAO = 'claude-haiku-5-5';
const LIMITE_PADRAO = 20;

export function configIA(env) {
  return {
    ativa: !!env.ANTHROPIC_API_KEY,
    modelo: env.IA_MODELO || MODELO_PADRAO,
    limite: Number(env.IA_LIMITE) > 0 ? Number(env.IA_LIMITE) : LIMITE_PADRAO,
  };
}

function diaLocal(fusoMin) {
  return new Date(Date.now() + fusoMin * 60000).toISOString().slice(0, 10);
}

export async function usoHoje(db, loja, env) {
  const cfg = configIA(env);
  const r = await db.prepare('SELECT perguntas FROM ia_uso WHERE loja_id = ? AND dia = ?')
    .bind(loja.id, diaLocal(loja.fuso_minutos)).first();
  const usadas = r ? r.perguntas : 0;
  return { ativa: cfg.ativa, usadas, limite: cfg.limite, restantes: Math.max(0, cfg.limite - usadas) };
}

async function montarContexto(db, loja) {
  const fuso = loja.fuso_minutos;
  const p30 = periodo('30d', fuso);
  const anteriorFim = p30.ini;
  const anteriorIni = new Date(new Date(p30.ini).getTime() - 30 * 86400000).toISOString();
  const pHoje = periodo('hoje', fuso);
  const p7 = periodo('7d', fuso);
  const desde45 = new Date(Date.now() - 45 * 86400000).toISOString();

  const [ult30, ant30, hoje, sem7, baixo, parados, contagem] = await Promise.all([
    relatorioVendas(db, loja.id, p30.ini, p30.fim, fuso, { limiteTop: 25 }),
    relatorioVendas(db, loja.id, anteriorIni, anteriorFim, fuso, { limiteTop: 10 }),
    relatorioVendas(db, loja.id, pHoje.ini, pHoje.fim, fuso, { limiteTop: 5 }),
    relatorioVendas(db, loja.id, p7.ini, p7.fim, fuso, { limiteTop: 10 }),
    estoqueBaixo(db, loja.id, 30),
    produtosParados(db, loja.id, desde45, 25),
    db.prepare('SELECT COUNT(*) AS produtos FROM produtos WHERE loja_id = ? AND ativo = 1').bind(loja.id).first(),
  ]);

  const enxuto = (r) => ({
    vendas: r.vendas, faturamento: r.faturamento, lucro_bruto_estimado: r.lucro_bruto, ticket_medio: r.ticket_medio,
    descontos: r.descontos, canceladas: r.canceladas, por_forma_pagamento: r.por_forma, por_origem: r.por_origem,
    mais_vendidos: r.top_produtos.map((t) => ({ nome: t.nome, unidade: t.unidade, quantidade: t.quantidade, total: t.total })),
  });

  return {
    loja: { nome: loja.nome, segmento: loja.segmento, cidade: loja.cidade || null },
    data_hoje: diaLocal(fuso),
    produtos_cadastrados: contagem?.produtos || 0,
    hoje: enxuto(hoje),
    ultimos_7_dias: enxuto(sem7),
    ultimos_30_dias: { ...enxuto(ult30), por_dia: ult30.por_dia, por_hora: ult30.por_hora },
    os_30_dias_anteriores: enxuto(ant30),
    estoque_baixo: baixo,
    parados_sem_venda_45_dias: parados,
  };
}

export async function perguntarIA(db, loja, env, pergunta, historico = []) {
  const cfg = configIA(env);
  if (!cfg.ativa) erro(503, 'O assistente de IA ainda não foi configurado neste servidor.');
  const uso = await usoHoje(db, loja, env);
  if (uso.restantes <= 0) erro(429, `Limite de ${cfg.limite} perguntas por dia atingido. Volta amanhã!`);

  const contexto = await montarContexto(db, loja);
  const sistema = [
    `Você é o assistente de vendas do Vendaí, um sistema de controle de vendas. Está ajudando a loja "${loja.nome}".`,
    'Responda sempre em português do Brasil, de forma direta e prática, como um consultor de comércio que fala com o dono da loja.',
    'Use somente os dados do JSON abaixo. Se a informação não estiver nos dados, diga isso claramente e não invente números.',
    'Valores em reais no formato R$ 1.234,56. Quantidades com a unidade (kg, un, m...).',
    'Resposta curta: no máximo uns 12 tópicos ou parágrafos curtos. Use **negrito** só para destacar números importantes e listas com "- ".',
    'Quando fizer sentido, termine com 1 a 3 sugestões de ação concretas (comprar, promover, ajustar preço, reforçar horário).',
    '"lucro_bruto_estimado" depende do custo cadastrado nos produtos; se os custos estiverem zerados, avise que o lucro não é confiável.',
    '',
    'DADOS DA LOJA (JSON):',
    JSON.stringify(contexto),
  ].join('\n');

  const mensagens = [];
  for (const h of historico.slice(-6)) {
    if ((h.papel === 'usuario' || h.papel === 'assistente') && h.texto) {
      mensagens.push({ role: h.papel === 'usuario' ? 'user' : 'assistant', content: txt(h.texto, 3000) });
    }
  }
  while (mensagens.length && mensagens[0].role !== 'user') mensagens.shift();
  mensagens.push({ role: 'user', content: pergunta });

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: cfg.modelo, max_tokens: 1000, system: sistema, messages: mensagens }),
  });
  if (!resp.ok) {
    const detalhe = await resp.text().catch(() => '');
    console.error('Erro na API da Anthropic', resp.status, detalhe.slice(0, 500));
    erro(502, 'O assistente não respondeu agora. Tente de novo em instantes.');
  }
  const dados = await resp.json();
  const texto = (dados.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();

  await db.prepare(
    `INSERT INTO ia_uso (loja_id, dia, perguntas) VALUES (?, ?, 1)
     ON CONFLICT(loja_id, dia) DO UPDATE SET perguntas = perguntas + 1`
  ).bind(loja.id, diaLocal(loja.fuso_minutos)).run();

  return { resposta: texto || 'Não consegui montar uma resposta.', restantes: uso.restantes - 1, gerado_em: agora() };
}
