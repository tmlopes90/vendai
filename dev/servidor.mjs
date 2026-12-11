// Servidor local do Vendaí (Node 22+), sem Cloudflare.
// Serve como ambiente de testes e é a base para rodar no servidor próprio:
//   - banco: SQLite em arquivo (mesmo SQL do D1)
//   - fotos: pasta no disco
//   - API: o mesmo núcleo de src/app.js
//
// Uso:  node dev/servidor.mjs            (porta 8788, dados em dev/.dados)
//       PORTA=3000 DADOS=/var/vendai node dev/servidor.mjs
// Variáveis opcionais: ANTHROPIC_API_KEY, IA_MODELO, IA_LIMITE (ou arquivo .dev.vars na raiz)

import http from 'node:http';
import { readFile, writeFile, mkdir, unlink, readdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { tratarRequisicao } from '../src/app.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLICO = path.join(RAIZ, 'public');
const DADOS = path.resolve(process.env.DADOS || path.join(RAIZ, 'dev', '.dados'));
const PORTA = Number(process.env.PORTA || 8788);

// ---- variáveis (.dev.vars no formato CHAVE=valor)
const env = {};
const arqVars = path.join(RAIZ, '.dev.vars');
if (existsSync(arqVars)) {
  for (const linha of readFileSync(arqVars, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
for (const k of ['ANTHROPIC_API_KEY', 'IA_MODELO', 'IA_LIMITE', 'SETUP_TOKEN']) if (process.env[k]) env[k] = process.env[k];

// ---- banco: SQLite com a mesma interface do D1
await mkdir(DADOS, { recursive: true });
const sqlite = new DatabaseSync(path.join(DADOS, 'vendai.sqlite'));
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function limpar(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}
function objeto(r) { return r ? { ...r } : null; }

class Comando {
  constructor(sql, params = []) { this.sql = sql; this.params = params; }
  bind(...p) { return new Comando(this.sql, p.map(limpar)); }
  async all() { return { results: sqlite.prepare(this.sql).all(...this.params).map(objeto), meta: {} }; }
  async first(col) {
    const r = objeto(sqlite.prepare(this.sql).get(...this.params));
    return r && col ? r[col] : r;
  }
  async run() {
    const r = sqlite.prepare(this.sql).run(...this.params);
    return { results: [], meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
  }
}
const db = {
  prepare: (sql) => new Comando(sql),
  async batch(cmds) {
    sqlite.exec('BEGIN');
    try {
      const out = [];
      for (const c of cmds) {
        const st = sqlite.prepare(c.sql);
        if (st.columns().length) out.push({ results: st.all(...c.params).map(objeto), meta: {} });
        else { const r = st.run(...c.params); out.push({ results: [], meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }); }
      }
      sqlite.exec('COMMIT');
      return out;
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  },
};

// ---- migrações (aplica as que ainda não rodaram)
sqlite.exec('CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT)');
const pastaMig = path.join(RAIZ, 'migrations');
for (const arq of (await readdir(pastaMig)).filter((f) => f.endsWith('.sql')).sort()) {
  if (sqlite.prepare('SELECT 1 FROM _migracoes WHERE nome = ?').get(arq)) continue;
  sqlite.exec(await readFile(path.join(pastaMig, arq), 'utf8'));
  sqlite.prepare('INSERT INTO _migracoes VALUES (?, ?)').run(arq, new Date().toISOString());
  console.log('Migração aplicada:', arq);
}

// ---- fotos em disco
const pastaFotos = path.join(DADOS, 'fotos');
const seguro = (chave) => {
  const p = path.resolve(pastaFotos, chave);
  if (!p.startsWith(pastaFotos + path.sep)) throw new Error('Caminho inválido');
  return p;
};
const fotos = {
  tipo: 'disco',
  async put(chave, bytes, contentType) {
    const p = seguro(chave);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, Buffer.from(bytes));
    await writeFile(p + '.tipo', contentType);
  },
  async get(chave) {
    try {
      const p = seguro(chave);
      return { body: await readFile(p), contentType: await readFile(p + '.tipo', 'utf8') };
    } catch { return null; }
  },
  async delete(chave) {
    const p = seguro(chave);
    await unlink(p).catch(() => {});
    await unlink(p + '.tipo').catch(() => {});
  },
};

// ---- IA falsa para testes sem chave (DEV_IA_FALSA=1)
if (process.env.DEV_IA_FALSA === '1') {
  env.ANTHROPIC_API_KEY = 'teste-local';
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, op) => {
    if (String(url).startsWith('https://api.anthropic.com/')) {
      const corpo = JSON.parse(op.body);
      const dados = corpo.system.split('DADOS DA LOJA (JSON):\n')[1] || '{}';
      const c = JSON.parse(dados);
      return new Response(JSON.stringify({ content: [{ type: 'text', text:
        `**Resposta de teste (IA falsa)**\n- Hoje: **${c.hoje?.vendas} vendas**, R$ ${c.hoje?.faturamento}\n- Últimos 30 dias: R$ ${c.ultimos_30_dias?.faturamento}\n- Pergunta: ${corpo.messages.at(-1).content}` }] }),
        { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return fetchOriginal(url, op);
  };
}

// ---- arquivos estáticos (imita o Cloudflare Pages)
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};
async function estatico(pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const candidatos = [rel, rel + '.html'];
  for (const c of candidatos) {
    const p = path.resolve(PUBLICO, '.' + c);
    if (!p.startsWith(PUBLICO)) continue;
    try {
      const corpo = await readFile(p);
      return { corpo, tipo: TIPOS[path.extname(p)] || 'application/octet-stream' };
    } catch { /* tenta o próximo */ }
  }
  return null;
}

const servidor = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `localhost:${PORTA}`;
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const url = new URL(req.url, `${proto}://${host}`);

    if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
      const corpo = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((ok) => {
        const partes = []; req.on('data', (d) => partes.push(d)); req.on('end', () => ok(Buffer.concat(partes)));
      });
      const cab = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cab.set(k, v);
      if (!cab.get('x-real-ip')) cab.set('x-real-ip', req.socket.remoteAddress || 'local');
      const resposta = await tratarRequisicao(new Request(url, { method: req.method, headers: cab, body: corpo }), { db, fotos, env });
      const h = {};
      resposta.headers.forEach((v, k) => { h[k] = v; });
      res.writeHead(resposta.status, h);
      res.end(Buffer.from(await resposta.arrayBuffer()));
      return;
    }

    // /nome-da-loja -> página pública da loja
    const seg = url.pathname.split('/').filter(Boolean);
    let alvo = url.pathname;
    if (seg.length === 1 && !seg[0].includes('.') && /^[a-z0-9-]{3,40}$/.test(seg[0]) && !['api', 'loja', 'icones', 'img'].includes(seg[0])) {
      alvo = '/loja';
    }
    const arq = await estatico(alvo);
    if (!arq) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Não encontrado'); return; }
    res.writeHead(200, { 'content-type': arq.tipo, 'cache-control': 'no-cache' });
    res.end(arq.corpo);
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end('Erro');
  }
});

servidor.listen(PORTA, () => {
  console.log(`Vendaí rodando em http://localhost:${PORTA}  (dados em ${DADOS})`);
  console.log(`IA: ${env.ANTHROPIC_API_KEY ? 'ativa' : 'desligada (sem ANTHROPIC_API_KEY)'}`);
});
