#!/usr/bin/env node
// VendAI — instalação local (servidor no próprio estabelecimento).
// Funciona sem internet: celulares, palms e o caixa acessam pela rede interna,
// e as impressoras térmicas recebem os pedidos direto deste computador.
//
// Uso:
//   node servidor/vendai-local.mjs                 inicia o servidor
//   node servidor/vendai-local.mjs convite         cria um link de convite para cadastrar a loja
//   node servidor/vendai-local.mjs senha <login>   define uma nova senha para um usuário
//   node servidor/vendai-local.mjs backup          copia o banco para a pasta de backups
//
// Configuração: arquivo vendai-local.json na pasta indicada por VENDAI_CONFIG (padrão: a raiz do VendAI).
// Segredos (ex.: ANTHROPIC_API_KEY) ficam no arquivo segredos.env ao lado dele, nunca no código.

import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { iniciarServidor, abrirBanco, RAIZ } from './nucleo.mjs';
import { iniciarImpressaoLocal } from './impressao.mjs';
import { sha256, tokenAleatorio, gerarHash } from '../src/auth.js';

const PASTA_CONFIG = path.resolve(process.env.VENDAI_CONFIG || RAIZ);
const ARQ_CONFIG = path.join(PASTA_CONFIG, 'vendai-local.json');

const PADRAO = {
  porta: 8080,                 // com HTTPS use 443
  dados: './dados',            // banco, fotos e backups
  endereco_publico: '',        // ex.: https://restaurante.vendai.takdev.com.br (usado nos links de convite)
  https: { certificado: '', chave: '' },  // arquivos .pem (fullchain e chave privada)
  backup_horas: 6,             // cópia automática do banco
  backup_manter: 30,
  imprimir: true,
};

function lerConfig() {
  if (!existsSync(ARQ_CONFIG)) {
    writeFileSync(ARQ_CONFIG, JSON.stringify(PADRAO, null, 2));
    console.log(`Criei o arquivo de configuração: ${ARQ_CONFIG}`);
  }
  const c = { ...PADRAO, ...JSON.parse(readFileSync(ARQ_CONFIG, 'utf8')) };
  c.dados = path.resolve(PASTA_CONFIG, c.dados);
  return c;
}

function lerSegredos() {
  const env = {};
  const arq = path.join(PASTA_CONFIG, 'segredos.env');
  if (existsSync(arq)) {
    for (const linha of readFileSync(arq, 'utf8').split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  for (const k of ['ANTHROPIC_API_KEY', 'IA_MODELO', 'IA_LIMITE']) if (process.env[k]) env[k] = process.env[k];
  return env;
}

function ipsDaRede() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

async function backup(sqlite, cfg) {
  const pasta = path.join(cfg.dados, 'backups');
  await mkdir(pasta, { recursive: true });
  const nome = `vendai-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}.sqlite`;
  const destino = path.join(pasta, nome);
  sqlite.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
  const { readdir, unlink } = await import('node:fs/promises');
  const antigos = (await readdir(pasta)).filter((f) => f.endsWith('.sqlite')).sort();
  for (const f of antigos.slice(0, Math.max(0, antigos.length - cfg.backup_manter))) await unlink(path.join(pasta, f)).catch(() => {});
  return destino;
}

function perguntarOculto(texto) {
  return new Promise((ok) => {
    process.stdout.write(texto);
    const entrada = process.stdin;
    let valor = '';
    entrada.setRawMode?.(true); entrada.resume(); entrada.setEncoding('utf8');
    const ler = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') { entrada.setRawMode?.(false); entrada.pause(); entrada.off('data', ler); process.stdout.write('\n'); ok(valor); }
      else if (ch === '\u0003') process.exit(1);
      else if (ch === '\u007f' || ch === '\b') valor = valor.slice(0, -1);
      else valor += ch;
    };
    entrada.on('data', ler);
  });
}

const cfg = lerConfig();
const comando = process.argv[2];

if (comando === 'convite') {
  const { db } = await abrirBanco(cfg.dados);
  const token = tokenAleatorio();
  const t = new Date().toISOString();
  const expira = new Date(Date.now() + 7 * 86400000).toISOString();
  await db.prepare('INSERT INTO convites (token_hash, nota, criado_em, expira_em) VALUES (?,?,?,?)').bind(await sha256(token), 'instalação local', t, expira).run();
  const base = cfg.endereco_publico || `${cfg.https.certificado ? 'https' : 'http'}://${ipsDaRede()[0] || 'localhost'}:${cfg.porta}`;
  console.log(`\nLink de convite (vale 7 dias, uso único):\n${base}/#convite=${token}\n`);
  process.exit(0);
}

if (comando === 'senha') {
  const login = process.argv[3];
  if (!login) { console.log('Uso: node servidor/vendai-local.mjs senha <e-mail ou login>'); process.exit(1); }
  const { db } = await abrirBanco(cfg.dados);
  const u = await db.prepare('SELECT id, nome FROM usuarios WHERE lower(email) = lower(?) OR lower(login) = lower(?)').bind(login, login).first();
  if (!u) { console.log('Usuário não encontrado.'); process.exit(1); }
  const s1 = await perguntarOculto(`Nova senha para ${u.nome} (mínimo 8 caracteres): `);
  const s2 = await perguntarOculto('Repita a senha: ');
  if (s1.length < 8 || s1 !== s2) { console.log('As senhas não conferem ou são curtas demais.'); process.exit(1); }
  const h = await gerarHash(s1);
  await db.prepare('UPDATE usuarios SET senha_hash = ?, senha_salt = ? WHERE id = ?').bind(h.hash, h.salt, u.id).run();
  await db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(u.id).run();
  console.log('Senha atualizada.');
  process.exit(0);
}

if (comando === 'backup') {
  const { sqlite } = await abrirBanco(cfg.dados);
  console.log('Backup salvo em', await backup(sqlite, cfg));
  process.exit(0);
}

// ---------------------------------------------------------------- servidor
const env = { ...lerSegredos(), VENDAI_MODO: 'local' };
let tls = null;
if (cfg.https?.certificado && cfg.https?.chave) {
  tls = { cert: readFileSync(path.resolve(PASTA_CONFIG, cfg.https.certificado)), key: readFileSync(path.resolve(PASTA_CONFIG, cfg.https.chave)) };
} else {
  // sem HTTPS o navegador não aceita cookie "Secure"; o login funciona, mas o app não fica instalável nem offline
  env.COOKIE_INSEGURO = '1';
}

await iniciarServidor({
  dados: cfg.dados, porta: cfg.porta, env, tls,
  aoIniciar: ({ db, sqlite }) => {
    if (cfg.imprimir) iniciarImpressaoLocal(db);
    const horas = Number(cfg.backup_horas) || 0;
    if (horas > 0) setInterval(() => backup(sqlite, cfg).catch((e) => console.error('[backup]', e.message)), horas * 3600000);
  },
});

const proto = tls ? 'https' : 'http';
console.log('\nVendAI — instalação local');
console.log(`Dados: ${cfg.dados}`);
console.log(`Acesse no caixa:     ${proto}://localhost:${cfg.porta}`);
for (const ip of ipsDaRede()) console.log(`Acesse pela rede:    ${proto}://${ip}:${cfg.porta}`);
if (cfg.endereco_publico) console.log(`Endereço configurado: ${cfg.endereco_publico}`);
if (!tls) console.log('\nAtenção: sem HTTPS. Funciona, mas configure o certificado para instalar o app nos celulares (ver LEIA-ME).');
console.log(`IA: ${env.ANTHROPIC_API_KEY ? 'ativa' : 'desligada (sem ANTHROPIC_API_KEY em segredos.env)'}`);
console.log(`Impressão direta: ${cfg.imprimir ? 'ligada' : 'desligada'}\n`);
