// Adaptador Cloudflare Pages Functions -> núcleo do Vendaí.
// Toda a regra de negócio fica em src/. Aqui só ligamos o D1, as fotos e as variáveis.

import { tratarRequisicao } from '../../src/app.js';
import { armazenamentoCloudflare } from '../../src/armazenamento.js';

export async function onRequest(context) {
  const { request, env } = context;
  if (!env.DB) {
    return new Response(JSON.stringify({ erro: 'Banco de dados (binding DB) não configurado.' }), {
      status: 500, headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
  return tratarRequisicao(request, { db: env.DB, fotos: armazenamentoCloudflare(env), env });
}
