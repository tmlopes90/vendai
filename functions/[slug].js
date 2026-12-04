// Endereço público da loja: vendai.takdev.com.br/nome-da-loja
// Qualquer caminho de um nível sem ponto (ex.: /pizzaria-do-ze) mostra a página da loja.
// Arquivos (/sw.js, /app.js...) e rotas reservadas seguem para os arquivos estáticos normalmente.

const RESERVADOS = new Set(['api', 'loja', 'icones', 'img', 'favicon']);

export async function onRequest(context) {
  const { request, params, env, next } = context;
  const slug = String(params.slug || '');
  if (request.method !== 'GET' || slug.includes('.') || RESERVADOS.has(slug) || !/^[a-z0-9-]{3,40}$/.test(slug)) {
    return next();
  }
  const url = new URL(request.url);
  url.pathname = '/loja';
  const pagina = await env.ASSETS.fetch(new Request(url.toString(), request));
  return new Response(pagina.body, {
    status: pagina.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
  });
}
