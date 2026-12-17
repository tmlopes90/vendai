// Núcleo do servidor VendAI em Node 22+ (sem Cloudflare).
// Usado pelo ambiente de testes (dev/servidor.mjs) e pela instalação local (servidor/vendai-local.mjs).
//   - banco: SQLite em arquivo, com a mesma interface do D1
//   - fotos: pasta no disco
//   - API: o mesmo núcleo de src/app.js; páginas: a pasta public/

import http from 'node:http';
import https from 'node:https';
import { readFile, writeFile, mkdir, unlink, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { tratarRequisicao } from '../src/app.js';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLICO = path.join(RAIZ, 'public');

// ---------------------------------------------------------------- banco
export async function abrirBanco(pastaDados) {
  await mkdir(pastaDados, { recursive: true });
  const sqlite = new DatabaseSync(path.join(pastaDados, 'vendai.sqlite'));
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  const limpar = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  const objeto = (r) => (r ? { ...r } : null);
  class Comando {
    constructor(sql, params = []) { this.sql = sql; this.params = params; }
    bind(...p) { return new Comando(this.sql, p.map(limpar)); }
    async all() { return { results: sqlite.prepare(this.sql).all(...this.params).map(objeto), meta: {} }; }
    async first(col) { const r = objeto(sqlite.prepare(this.sql).get(...this.params)); return r && col ? r[col] : r; }
    async run() {
      const r = sqlite.prepare(this.sql).run(...this.params);
      return { results: [], meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } };
    }
  }
  const db = {
    prepare: (sql) => new Comando(sql),
    async batch(cmds) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const c of cmds) {
          const st = sqlite.prepare(c.sql);
          if (st.columns().length) out.push({ results: st.all(...c.params).map(objeto), meta: {} });
          else { const r = st.run(...c.params); out.push({ results: [], meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }); }
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    },
  };

  // migrações que ainda não rodaram
  sqlite.exec('CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT)');
  const pastaMig = path.join(RAIZ, 'migrations');
  for (const arq of (await readdir(pastaMig)).filter((f) => f.endsWith('.sql')).sort()) {
    if (sqlite.prepare('SELECT 1 FROM _migracoes WHERE nome = ?').get(arq)) continue;
    sqlite.exec('BEGIN');
    try {
      sqlite.exec(await readFile(path.join(pastaMig, arq), 'utf8'));
      sqlite.prepare('INSERT INTO _migracoes VALUES (?, ?)').run(arq, new Date().toISOString());
      sqlite.exec('COMMIT');
    } catch (e) { sqlite.exec('ROLLBACK'); throw new Error(`Falha na migração ${arq}: ${e.message}`); }
    console.log('Migração aplicada:', arq);
  }
  return { db, sqlite };
}

// ---------------------------------------------------------------- fotos em disco
export function fotosEmDisco(pastaDados) {
  const pasta = path.join(pastaDados, 'fotos');
  const seguro = (chave) => {
    const p = path.resolve(pasta, chave);
    if (!p.startsWith(pasta + path.sep)) throw new Error('Caminho inválido');
    return p;
  };
  return {
    tipo: 'disco',
    async put(chave, bytes, contentType) {
      const p = seguro(chave);
      await mkdir(path.dirname(p), { recursive: true });
      await writeFile(p, Buffer.from(bytes));
      await writeFile(p + '.tipo', contentType);
    },
    async get(chave) {
      try { const p = seguro(chave); return { body: await readFile(p), contentType: await readFile(p + '.tipo', 'utf8') }; } catch { return null; }
    },
    async delete(chave) {
      const p = seguro(chave);
      await unlink(p).catch(() => {}); await unlink(p + '.tipo').catch(() => {});
    },
  };
}

// ---------------------------------------------------------------- HTTP
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

async function estatico(pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  for (const c of [rel, rel + '.html']) {
    const p = path.resolve(PUBLICO, '.' + c);
    if (!p.startsWith(PUBLICO + path.sep)) continue;
    try { return { corpo: await readFile(p), tipo: TIPOS[path.extname(p)] || 'application/octet-stream' }; } catch { /* próximo */ }
  }
  return null;
}

// cabeçalhos de segurança do arquivo public/_headers (o mesmo que o Cloudflare usa)
async function lerHeaders() {
  const regras = [];
  try {
    let atual = null;
    for (const linha of (await readFile(path.join(PUBLICO, '_headers'), 'utf8')).split('\n')) {
      if (!linha.trim() || linha.trim().startsWith('#')) continue;
      if (!/^\s/.test(linha)) { atual = { padrao: linha.trim(), cab: {} }; regras.push(atual); continue; }
      const m = linha.trim().match(/^([^:]+):\s*(.*)$/);
      if (m && atual) atual.cab[m[1].toLowerCase()] = m[2];
    }
  } catch { /* sem _headers */ }
  return (caminho) => {
    const out = {};
    for (const r of regras) {
      const re = new RegExp('^' + r.padrao.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      if (re.test(caminho)) Object.assign(out, r.cab);
    }
    return out;
  };
}

export async function iniciarServidor({ dados, porta, env = {}, tls = null, host = '0.0.0.0', aoIniciar } = {}) {
  const { db, sqlite } = await abrirBanco(dados);
  const fotos = fotosEmDisco(dados);
  const headersDe = await lerHeaders();

  const tratar = async (req, res) => {
    try {
      const hostH = req.headers.host || `localhost:${porta}`;
      const proto = tls ? 'https' : (req.headers['x-forwarded-proto'] || 'http');
      const url = new URL(req.url, `${proto}://${hostH}`);

      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        const corpo = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((ok, falha) => {
          const partes = []; let tam = 0;
          req.on('data', (d) => { tam += d.length; if (tam > 8e6) { req.destroy(); falha(new Error('grande')); } else partes.push(d); });
          req.on('end', () => ok(Buffer.concat(partes)));
        });
        const cab = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cab.set(k, v);
        cab.set('x-real-ip', req.socket.remoteAddress || 'local');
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
      if (seg.length === 1 && !seg[0].includes('.') && /^[a-z0-9-]{3,40}$/.test(seg[0]) && !['api', 'loja', 'icones', 'img'].includes(seg[0])) alvo = '/loja';
      const arq = await estatico(alvo);
      if (!arq) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Não encontrado'); return; }
      res.writeHead(200, { ...headersDe(url.pathname), 'content-type': arq.tipo, 'cache-control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : arq.corpo);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.writeHead(500);
      res.end('Erro');
    }
  };

  const servidor = tls ? https.createServer(tls, tratar) : http.createServer(tratar);
  await new Promise((ok) => servidor.listen(porta, host, ok));
  if (aoIniciar) aoIniciar({ db, sqlite });
  return { servidor, db, sqlite };
}
