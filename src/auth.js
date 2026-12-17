// Senhas, PIN, sessões e bloqueio por tentativas.
// Usa apenas Web Crypto (funciona no Cloudflare e no Node 20+).

import { agora, somarMinutos, erro } from './util.js';

const enc = new TextEncoder();
const ITERACOES = 100000;

export const SESSAO_HORAS = 12;          // login completo vale por um turno
export const INATIVIDADE_MIN = 15;       // depois disso a tela bloqueia e pede PIN
export const COOKIE = 'vendai_sessao';

function paraB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function deB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// O PIN tem poucos dígitos: quem protege é o limite de tentativas, não o custo do hash.
// Por isso usa menos iterações e economiza CPU (o plano Free do Cloudflare dá 10 ms por requisição).
export const ITERACOES_PIN = 10000;

async function derivar(segredo, salt, iteracoes) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(segredo), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteracoes }, chave, 256);
}

// O hash gravado leva o número de iterações na frente ("100000$...") para poder mudar no futuro.
export async function gerarHash(segredo, iteracoes = ITERACOES) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await derivar(segredo, salt, iteracoes);
  return { hash: `${iteracoes}$${paraB64(bits)}`, salt: paraB64(salt) };
}

export async function conferirHash(segredo, hashGravado, salt) {
  if (!hashGravado || !salt) return false;
  const [iterTxt, hash] = hashGravado.includes('$') ? hashGravado.split('$') : [String(ITERACOES), hashGravado];
  const iteracoes = Number(iterTxt) || ITERACOES;
  const bits = new Uint8Array(await derivar(segredo, deB64(salt), iteracoes));
  const esperado = deB64(hash);
  if (bits.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < bits.length; i++) dif |= bits[i] ^ esperado[i];
  return dif === 0;
}

export async function sha256(texto) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function tokenAleatorio() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return paraB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function lerCookie(req, nome) {
  const c = req.headers.get('cookie') || '';
  for (const parte of c.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function cookieSessao(token, maxAgeSeg, seguro = true) {
  return `${COOKIE}=${token}; Path=/; HttpOnly;${seguro ? " Secure;" : ""} SameSite=Lax; Max-Age=${maxAgeSeg}`;
}

export async function criarSessao(db, usuario) {
  const token = tokenAleatorio();
  const h = await sha256(token);
  const t = agora();
  await db.prepare(
    'INSERT INTO sessoes (token_hash, usuario_id, loja_id, criada_em, expira_em, ultimo_uso) VALUES (?,?,?,?,?,?)'
  ).bind(h, usuario.id, usuario.loja_id, t, somarMinutos(t, SESSAO_HORAS * 60), t).run();
  // limpeza oportunista de sessões vencidas deste usuário
  await db.prepare('DELETE FROM sessoes WHERE usuario_id = ? AND expira_em < ?').bind(usuario.id, t).run();
  return token;
}

// ---- bloqueio por tentativas (login, PIN, pedidos públicos) ----

export async function verificarBloqueio(db, chave) {
  const r = await db.prepare('SELECT bloqueado_ate FROM tentativas WHERE chave = ?').bind(chave).first();
  if (r && r.bloqueado_ate && r.bloqueado_ate > agora()) {
    const min = Math.ceil((new Date(r.bloqueado_ate) - Date.now()) / 60000);
    erro(429, `Muitas tentativas. Tente de novo em ${min} min.`);
  }
}

// Registra uma ocorrência. Ao atingir "limite" dentro de "janelaMin", bloqueia por "bloqueioMin".
export async function registrarTentativa(db, chave, { limite = 5, janelaMin = 15, bloqueioMin = 15 } = {}) {
  const t = agora();
  const r = await db.prepare('SELECT falhas, janela_inicio FROM tentativas WHERE chave = ?').bind(chave).first();
  let falhas = 1;
  let inicio = t;
  if (r && somarMinutos(r.janela_inicio, janelaMin) > t) {
    falhas = r.falhas + 1;
    inicio = r.janela_inicio;
  }
  const bloqueio = falhas >= limite ? somarMinutos(t, bloqueioMin) : null;
  await db.prepare(
    `INSERT INTO tentativas (chave, falhas, janela_inicio, bloqueado_ate) VALUES (?,?,?,?)
     ON CONFLICT(chave) DO UPDATE SET falhas = excluded.falhas, janela_inicio = excluded.janela_inicio, bloqueado_ate = excluded.bloqueado_ate`
  ).bind(chave, bloqueio ? 0 : falhas, bloqueio ? t : inicio, bloqueio).run();
  return { falhas, bloqueado: !!bloqueio };
}

export async function limparTentativas(db, chave) {
  await db.prepare('DELETE FROM tentativas WHERE chave = ?').bind(chave).run();
}
