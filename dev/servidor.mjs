// Ambiente de testes do VendAI (Node 22+): mesmo servidor da instalação local, com dados em dev/.dados.
// Uso:  node dev/servidor.mjs            (porta 8788)
//       PORTA=3000 DADOS=/tmp/vendai node dev/servidor.mjs
// Opcionais: ANTHROPIC_API_KEY, IA_MODELO, IA_LIMITE (ou arquivo .dev.vars na raiz);
//            DEV_IA_FALSA=1 simula a IA; VENDAI_MODO=local testa como instalação local (imprime direto).

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { iniciarServidor, RAIZ } from '../servidor/nucleo.mjs';
import { iniciarImpressaoLocal } from '../servidor/impressao.mjs';

const DADOS = path.resolve(process.env.DADOS || path.join(RAIZ, 'dev', '.dados'));
const PORTA = Number(process.env.PORTA || 8788);

const env = {};
const arqVars = path.join(RAIZ, '.dev.vars');
if (existsSync(arqVars)) {
  for (const linha of readFileSync(arqVars, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
for (const k of ['ANTHROPIC_API_KEY', 'IA_MODELO', 'IA_LIMITE', 'VENDAI_MODO']) if (process.env[k]) env[k] = process.env[k];

// IA falsa para testes sem chave
if (process.env.DEV_IA_FALSA === '1') {
  env.ANTHROPIC_API_KEY = 'teste-local';
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, op) => {
    if (String(url).startsWith('https://api.anthropic.com/')) {
      const corpo = JSON.parse(op.body);
      const c = JSON.parse(corpo.system.split('DADOS DA LOJA (JSON):\n')[1] || '{}');
      return new Response(JSON.stringify({ content: [{ type: 'text', text:
        `**Resposta de teste (IA falsa)**\n- Hoje: **${c.hoje?.vendas} vendas**, R$ ${c.hoje?.faturamento}\n- Últimos 30 dias: R$ ${c.ultimos_30_dias?.faturamento}\n- Pergunta: ${corpo.messages.at(-1).content}` }] }),
        { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return fetchOriginal(url, op);
  };
}

await iniciarServidor({
  dados: DADOS, porta: PORTA, env, host: '127.0.0.1',
  aoIniciar: ({ db }) => { if (env.VENDAI_MODO === 'local') iniciarImpressaoLocal(db); },
});
console.log(`Vendaí rodando em http://localhost:${PORTA}  (dados em ${DADOS})`);
console.log(`IA: ${env.ANTHROPIC_API_KEY ? 'ativa' : 'desligada (sem ANTHROPIC_API_KEY)'}`);
