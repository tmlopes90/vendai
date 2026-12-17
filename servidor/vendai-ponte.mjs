#!/usr/bin/env node
// VendAI — ponte de impressão (para quem usa o VendAI na nuvem).
// Fica rodando no computador da loja: busca na nuvem os pedidos para imprimir
// e manda para as térmicas da rede local (cozinha, bar, caixa). Só faz conexões de saída:
// não precisa de IP fixo nem abrir portas no roteador.
//
// Uso: node servidor/vendai-ponte.mjs
// Configuração no arquivo ponte.env (na pasta indicada por VENDAI_CONFIG, padrão a raiz do VendAI):
//   VENDAI_SERVIDOR=https://vendai.takdev.com.br
//   VENDAI_PONTE_TOKEN=(gerado em Ajustes › Impressoras › Ponte de impressão)

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './nucleo.mjs';
import { imprimirTrabalho } from './impressao.mjs';

const arq = path.join(path.resolve(process.env.VENDAI_CONFIG || RAIZ), 'ponte.env');
const cfg = { VENDAI_SERVIDOR: 'https://vendai.takdev.com.br' };
if (existsSync(arq)) {
  for (const linha of readFileSync(arq, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) cfg[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
for (const k of ['VENDAI_SERVIDOR', 'VENDAI_PONTE_TOKEN']) if (process.env[k]) cfg[k] = process.env[k];
if (!cfg.VENDAI_PONTE_TOKEN) { console.error(`Falta o VENDAI_PONTE_TOKEN no arquivo ${arq}.`); process.exit(1); }

const base = cfg.VENDAI_SERVIDOR.replace(/\/+$/, '');
const cab = { authorization: `Bearer ${cfg.VENDAI_PONTE_TOKEN}`, 'content-type': 'application/json' };
let falhasSeguidas = 0;

async function ciclo() {
  const r = await fetch(`${base}/api/ponte/fila`, { headers: cab, signal: AbortSignal.timeout(15000) });
  if (r.status === 401) { console.error('Token recusado. Gere outro em Ajustes › Impressoras e atualize o ponte.env.'); process.exit(1); }
  if (!r.ok) throw new Error(`Servidor respondeu ${r.status}`);
  const { trabalhos } = await r.json();
  for (const j of trabalhos) {
    let ok = true; let erro = null;
    try { await imprimirTrabalho(j); console.log(`[${new Date().toLocaleTimeString('pt-BR')}] ${j.tipo} → ${j.impressora}`); }
    catch (e) { ok = false; erro = e.message; console.error(`[${new Date().toLocaleTimeString('pt-BR')}] falhou em ${j.impressora}: ${e.message}`); }
    await fetch(`${base}/api/ponte/fila/${j.id}`, { method: 'POST', headers: cab, body: JSON.stringify({ ok, erro }), signal: AbortSignal.timeout(15000) }).catch(() => {});
  }
  return trabalhos.length;
}

console.log(`VendAI — ponte de impressão conectando em ${base}`);
for (;;) {
  try {
    const n = await ciclo();
    if (falhasSeguidas) console.log('Conexão com o VendAI restabelecida.');
    falhasSeguidas = 0;
    await new Promise((ok) => setTimeout(ok, n ? 300 : 2000));
  } catch (e) {
    falhasSeguidas++;
    if (falhasSeguidas === 1 || falhasSeguidas % 30 === 0) console.error('Sem conexão com o VendAI:', e.message);
    await new Promise((ok) => setTimeout(ok, Math.min(30000, 2000 * falhasSeguidas)));
  }
}
