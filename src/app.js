// Núcleo da API do Vendaí.
// Não depende do Cloudflare: recebe um Request e um "ambiente" com
//   db     -> banco com interface do D1 (prepare/bind/all/first/run e batch)
//   fotos  -> armazenamento com put/get/delete (ou null)
//   env    -> variáveis (ANTHROPIC_API_KEY, IA_MODELO, IA_LIMITE...)
// Assim, no servidor próprio, só muda o adaptador (ver dev/servidor.mjs).

import {
  ErroHttp, erro, json, agora, somarMinutos, txt, num, r2, r3, slugify, SLUGS_RESERVADOS,
  emailValido, soDigitos, jsonSeguro, UNIDADES, FORMAS_PAGAMENTO,
} from './util.js';
import {
  gerarHash, conferirHash, sha256, tokenAleatorio, lerCookie, cookieSessao, criarSessao,
  verificarBloqueio, registrarTentativa, limparTentativas, COOKIE, SESSAO_HORAS, INATIVIDADE_MIN, ITERACOES_PIN,
} from './auth.js';
import { listaSegmentos, segmentoPorId, MODOS_TELA, modoPadrao } from './segmentos.js';
import { periodo, relatorioVendas, estoqueBaixo } from './relatorios.js';
import { perguntarIA, usoHoje, configIA } from './ia.js';
import {
  setoresDaLoja, validarSetores, SETOR_CAIXA, blocosConta, blocosTeste, comandoEnfileirar, enfileirarProducao,
  impressorasDoSetor, reivindicar, concluir,
} from './impressao.js';

// ---------------------------------------------------------------- roteador

const rotas = [];
function rota(metodo, caminho, opcoes, fn) {
  rotas.push({ metodo, partes: caminho.split('/').filter(Boolean), opcoes, fn });
}
function casar(partes, segs) {
  const params = {};
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (p === '*') { params['*'] = segs.slice(i).join('/'); return params; }
    if (i >= segs.length) return null;
    if (p.startsWith(':')) params[p.slice(1)] = segs[i];
    else if (p !== segs[i]) return null;
  }
  return segs.length === partes.length ? params : null;
}

const PUBLICO = { publico: true };
const TODOS = {};
const GESTAO = { papeis: ['dono', 'gerente'] };
const DONO = { papeis: ['dono'] };
const ADMIN = { admin: true };
const FECHA_CONTA = { papeis: ['dono', 'gerente', 'caixa'] };

export async function tratarRequisicao(req, ambiente) {
  const url = new URL(req.url);
  const segs = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  const ctx = {
    req, url, db: ambiente.db, fotos: ambiente.fotos || null, env: ambiente.env || {},
    ip: req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'local',
    cabecalhos: {},
  };
  try {
    const escrita = !['GET', 'HEAD'].includes(req.method);
    for (const r of rotas) {
      if (r.metodo !== req.method && !(r.metodo === 'GET' && req.method === 'HEAD')) continue;
      const params = casar(r.partes, segs);
      if (!params) continue;
      ctx.params = params;
      if (r.opcoes.ponte) {
        // ponte de impressão: programa no computador da loja, autenticado por token próprio
        ctx.ponte = await carregarPonte(ctx);
      } else if (escrita) {
        // escritas só são aceitas vindas do próprio site
        const origem = req.headers.get('origin');
        if (!origem || origem !== url.origin) erro(403, 'Origem não permitida.');
      }
      if (!r.opcoes.publico && !r.opcoes.ponte) {
        ctx.sessao = await carregarSessao(ctx, r.opcoes);
        if (r.opcoes.papeis && !r.opcoes.papeis.includes(ctx.sessao.usuario.papel)) {
          erro(403, 'Seu usuário não tem permissão para isso.');
        }
        if (r.opcoes.admin && !ctx.sessao.usuario.admin) erro(403, 'Área restrita ao administrador da plataforma.');
      }
      if (!r.opcoes.corpoBruto && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const t = await req.text();
        if (t.length > 200000) erro(413, 'Dados grandes demais.');
        ctx.body = t ? jsonSeguro(t, null) : {};
        if (ctx.body === null || typeof ctx.body !== 'object') erro(400, 'Dados inválidos.');
      }
      const res = await r.fn(ctx);
      if (res instanceof Response) return res;
      return json(res ?? { ok: true }, 200, ctx.cabecalhos);
    }
    if (escrita) {
      const origem = req.headers.get('origin');
      if (!origem || origem !== url.origin) erro(403, 'Origem não permitida.');
    }
    erro(404, 'Rota não encontrada.');
  } catch (e) {
    if (e instanceof ErroHttp) return json({ erro: e.message, ...(e.extra || {}) }, e.status, ctx.cabecalhos);
    console.error('Erro interno', e);
    return json({ erro: 'Erro interno. Tente de novo.' }, 500);
  }
}

// No servidor local sem HTTPS o navegador recusa cookie "Secure"; só então ele sai sem essa marca.
const cookie = (ctx, token, maxAge) => cookieSessao(token, maxAge, ctx.env.COOKIE_INSEGURO !== '1');

async function carregarPonte(ctx) {
  const m = (ctx.req.headers.get('authorization') || '').match(/^Bearer\s+([A-Za-z0-9_-]{20,100})$/);
  if (!m) erro(401, 'Token da ponte ausente.');
  const p = await um(ctx.db, 'SELECT * FROM pontes WHERE token_hash = ? AND ativo = 1', await sha256(m[1]));
  if (!p) erro(401, 'Token da ponte inválido ou desativado.');
  await exec(ctx.db, 'UPDATE pontes SET ultimo_contato = ? WHERE id = ?', agora(), p.id);
  return p;
}

// ---------------------------------------------------------------- helpers de banco

const todos = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).all()).results || [];
const um = (db, sql, ...p) => db.prepare(sql).bind(...p).first();
const exec = (db, sql, ...p) => db.prepare(sql).bind(...p).run();

async function lojaDaSessao(ctx) {
  const l = await um(ctx.db, 'SELECT * FROM lojas WHERE id = ?', ctx.sessao.loja_id);
  if (!l) erro(404, 'Loja não encontrada.');
  return l;
}

function lojaPublica(l) {
  return {
    id: l.id, slug: l.slug, nome: l.nome, segmento: l.segmento, whatsapp: l.whatsapp, endereco: l.endereco,
    cidade: l.cidade, logo: l.logo, cor: l.cor, aceita_pedidos: !!l.aceita_pedidos, faz_entrega: !!l.faz_entrega,
    faz_retirada: !!l.faz_retirada, taxa_entrega: l.taxa_entrega, pedido_minimo: l.pedido_minimo, horario: l.horario,
    fuso_minutos: l.fuso_minutos, configurada: !!l.configurada, modo_tela: l.modo_tela || 'cardapio',
    usa_mesas: !!l.usa_mesas, taxa_servico_pct: l.taxa_servico_pct ?? 10, setores: setoresDaLoja(l),
  };
}

// ---------------------------------------------------------------- sessão

async function carregarSessao(ctx, opcoes) {
  const token = lerCookie(ctx.req, COOKIE);
  if (!token) erro(401, 'Faça login para continuar.');
  const h = await sha256(token);
  const s = await um(ctx.db,
    `SELECT s.*, u.nome, u.email, u.login, u.papel, u.ativo, u.admin_plataforma FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = ?`, h);
  const t = agora();
  if (!s || s.expira_em < t || !s.ativo) {
    if (s) await exec(ctx.db, 'DELETE FROM sessoes WHERE token_hash = ?', h);
    ctx.cabecalhos['set-cookie'] = cookie(ctx, '', 0);
    erro(401, 'Sua sessão terminou. Faça login de novo.');
  }
  const ociosa = somarMinutos(s.ultimo_uso, INATIVIDADE_MIN) < t;
  const bloqueada = !!s.bloqueada || ociosa;
  if (bloqueada) {
    if (!s.bloqueada) await exec(ctx.db, 'UPDATE sessoes SET bloqueada = 1 WHERE token_hash = ?', h);
    if (!opcoes.permiteBloqueada) erro(423, 'Tela bloqueada. Digite seu PIN.', { bloqueada: true });
  } else if (somarMinutos(s.ultimo_uso, 1) < t) {
    // grava o último uso no máximo 1 vez por minuto (economiza gravações no banco)
    await exec(ctx.db, 'UPDATE sessoes SET ultimo_uso = ? WHERE token_hash = ?', t, h);
  }
  return {
    token_hash: h, loja_id: s.loja_id, bloqueada, falhas_pin: s.falhas_pin, expira_em: s.expira_em,
    usuario: { id: s.usuario_id, nome: s.nome, email: s.email, login: s.login, papel: s.papel, admin: !!s.admin_plataforma },
  };
}

// ---------------------------------------------------------------- públicas: cadastro e login

rota('GET', 'segmentos', PUBLICO, () => ({ segmentos: listaSegmentos(), unidades: UNIDADES }));

rota('GET', 'slug-disponivel', PUBLICO, async (ctx) => {
  const slug = slugify(ctx.url.searchParams.get('slug'));
  if (slug.length < 3 || SLUGS_RESERVADOS.has(slug)) return { slug, disponivel: false };
  const r = await um(ctx.db, 'SELECT 1 AS x FROM lojas WHERE slug = ?', slug);
  return { slug, disponivel: !r };
});

function validarSenha(s) {
  if (typeof s !== 'string' || s.length < 8) erro(400, 'A senha precisa ter pelo menos 8 caracteres.');
  if (s.length > 200) erro(400, 'Senha longa demais.');
}
function validarPin(p) {
  if (!/^\d{4,6}$/.test(String(p || ''))) erro(400, 'O PIN precisa ter de 4 a 6 números.');
}

async function conviteValido(db, token) {
  if (!token || typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const c = await um(db, 'SELECT * FROM convites WHERE token_hash = ?', await sha256(token));
  if (!c || c.cancelado || c.usado_em || c.expira_em < agora()) return null;
  return c;
}

rota('GET', 'convite/:token', PUBLICO, async (ctx) => {
  await verificarBloqueio(ctx.db, `convite:${ctx.ip}`);
  const c = await conviteValido(ctx.db, ctx.params.token);
  if (!c) {
    await registrarTentativa(ctx.db, `convite:${ctx.ip}`, { limite: 20, janelaMin: 30, bloqueioMin: 30 });
    erro(404, 'Este convite não é válido, já foi usado ou venceu. Peça um novo à TAK Dev.');
  }
  return { valido: true, nota: c.nota, expira_em: c.expira_em };
});

rota('POST', 'cadastro', PUBLICO, async (ctx) => {
  const b = ctx.body;
  await verificarBloqueio(ctx.db, `cadastro:${ctx.ip}`);
  const convite = await conviteValido(ctx.db, b.convite);
  if (!convite) {
    await registrarTentativa(ctx.db, `cadastro:${ctx.ip}`, { limite: 10, janelaMin: 60, bloqueioMin: 60 });
    erro(403, 'Para criar uma loja é preciso um convite válido da TAK Dev.');
  }
  const lojaNome = txt(b.loja_nome, 80);
  const slug = slugify(b.slug || lojaNome);
  const segmento = segmentoPorId(b.segmento) || segmentoPorId('outro'); // o ramo é escolhido no primeiro login
  const nome = txt(b.nome, 80);
  const email = txt(b.email, 120).toLowerCase();
  if (lojaNome.length < 2) erro(400, 'Informe o nome da loja.');
  if (slug.length < 3 || SLUGS_RESERVADOS.has(slug)) erro(400, 'Escolha outro endereço para a loja.');
  if (nome.length < 2) erro(400, 'Informe seu nome.');
  if (!emailValido(email)) erro(400, 'E-mail inválido.');
  validarSenha(b.senha);
  validarPin(b.pin);
  if (await um(ctx.db, 'SELECT 1 AS x FROM usuarios WHERE email = ?', email)) erro(409, 'Este e-mail já tem cadastro. Faça login.');
  if (await um(ctx.db, 'SELECT 1 AS x FROM lojas WHERE slug = ?', slug)) erro(409, 'Esse endereço de loja já está em uso.');

  const t = agora();
  // reserva o convite antes de criar (evita usar o mesmo convite duas vezes ao mesmo tempo)
  const reserva = await exec(ctx.db, 'UPDATE convites SET usado_em = ? WHERE id = ? AND usado_em IS NULL', t, convite.id);
  if (!reserva.meta.changes) erro(409, 'Este convite acabou de ser usado.');
  const whatsapp = soDigitos(b.whatsapp).slice(0, 13);
  const rl = await exec(ctx.db,
    `INSERT INTO lojas (slug, nome, segmento, whatsapp, cidade, configurada, modo_tela, criado_em) VALUES (?,?,?,?,?,?,?,?)`,
    slug, lojaNome, segmento.id, whatsapp || null, txt(b.cidade, 80) || null, b.segmento ? 1 : 0, modoPadrao(segmento.id), t);
  const lojaId = rl.meta.last_row_id;
  const senha = await gerarHash(b.senha);
  const pin = await gerarHash(String(b.pin), ITERACOES_PIN);
  const ru = await exec(ctx.db,
    `INSERT INTO usuarios (loja_id, nome, email, senha_hash, senha_salt, pin_hash, pin_salt, papel, criado_em)
     VALUES (?,?,?,?,?,?,?,'dono',?)`,
    lojaId, nome, email, senha.hash, senha.salt, pin.hash, pin.salt, t);
  await exec(ctx.db, 'UPDATE convites SET loja_id = ? WHERE id = ?', lojaId, convite.id);
  const importados = b.segmento && b.importar_catalogo ? await importarCatalogo(ctx.db, lojaId, segmento.id) : 0;
  const token = await criarSessao(ctx.db, { id: ru.meta.last_row_id, loja_id: lojaId });
  ctx.cabecalhos['set-cookie'] = cookie(ctx, token, SESSAO_HORAS * 3600);
  return { ok: true, slug, importados };
});

rota('POST', 'login', PUBLICO, async (ctx) => {
  const login = txt(ctx.body.login ?? ctx.body.email, 120).toLowerCase();
  const senha = String(ctx.body.senha || '');
  const chave = `login:${login}`;
  await verificarBloqueio(ctx.db, chave);
  const u = login ? await um(ctx.db, 'SELECT * FROM usuarios WHERE email = ? OR login = ?', login, login) : null;
  const ok = u && u.ativo && (await conferirHash(senha, u.senha_hash, u.senha_salt));
  if (!ok) {
    const r = await registrarTentativa(ctx.db, chave, { limite: 5, janelaMin: 15, bloqueioMin: 15 });
    erro(401, r.bloqueado ? 'Muitas tentativas erradas. Aguarde 15 minutos.' : 'Usuário ou senha incorretos.');
  }
  await limparTentativas(ctx.db, chave);
  const token = await criarSessao(ctx.db, u);
  ctx.cabecalhos['set-cookie'] = cookie(ctx, token, SESSAO_HORAS * 3600);
  return { ok: true };
});

// ---------------------------------------------------------------- administração da plataforma (TAK Dev)

const DIAS_CONVITE = 7;

rota('GET', 'admin/convites', ADMIN, async (ctx) => ({
  convites: await todos(ctx.db,
    `SELECT c.id, c.nota, c.criado_em, c.expira_em, c.usado_em, c.cancelado, l.nome AS loja, l.slug
     FROM convites c LEFT JOIN lojas l ON l.id = c.loja_id ORDER BY c.id DESC LIMIT 100`),
}));

rota('POST', 'admin/convites', ADMIN, async (ctx) => {
  const token = tokenAleatorio();
  const t = agora();
  const expira = somarMinutos(t, DIAS_CONVITE * 24 * 60);
  await exec(ctx.db, 'INSERT INTO convites (token_hash, nota, criado_por, criado_em, expira_em) VALUES (?,?,?,?,?)',
    await sha256(token), txt(ctx.body.nota, 120) || null, ctx.sessao.usuario.id, t, expira);
  // o token só é mostrado agora; no banco fica apenas o hash
  return { link: `${ctx.url.origin}/#convite=${token}`, expira_em: expira };
});

rota('DELETE', 'admin/convites/:id', ADMIN, async (ctx) => {
  await exec(ctx.db, 'UPDATE convites SET cancelado = 1 WHERE id = ? AND usado_em IS NULL', Number(ctx.params.id));
  return { ok: true };
});

rota('GET', 'admin/lojas', ADMIN, async (ctx) => ({
  lojas: await todos(ctx.db,
    `SELECT l.id, l.nome, l.slug, l.segmento, l.cidade, l.criado_em,
       (SELECT COUNT(*) FROM usuarios u WHERE u.loja_id = l.id AND u.ativo = 1) AS usuarios,
       (SELECT COUNT(*) FROM produtos p WHERE p.loja_id = l.id AND p.ativo = 1) AS produtos,
       (SELECT COUNT(*) FROM vendas v WHERE v.loja_id = l.id AND v.status = 'concluida') AS vendas,
       (SELECT MAX(v.criado_em) FROM vendas v WHERE v.loja_id = l.id) AS ultima_venda
     FROM lojas l ORDER BY l.id DESC LIMIT 500`),
}));

// ---------------------------------------------------------------- sessão autenticada

rota('GET', 'sessao', { permiteBloqueada: true }, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  return {
    usuario: ctx.sessao.usuario, loja: lojaPublica(loja), bloqueada: ctx.sessao.bloqueada,
    expira_em: ctx.sessao.expira_em, inatividade_min: INATIVIDADE_MIN, ia: configIA(ctx.env).ativa,
    fotos: !!ctx.fotos, instalacao: ctx.env.VENDAI_MODO === 'local' ? 'local' : 'nuvem',
  };
});

rota('POST', 'ping', TODOS, () => ({ ok: true }));

rota('POST', 'bloquear', { permiteBloqueada: true }, async (ctx) => {
  await exec(ctx.db, 'UPDATE sessoes SET bloqueada = 1 WHERE token_hash = ?', ctx.sessao.token_hash);
  return { ok: true };
});

rota('POST', 'desbloquear', { permiteBloqueada: true }, async (ctx) => {
  const u = await um(ctx.db, 'SELECT pin_hash, pin_salt FROM usuarios WHERE id = ?', ctx.sessao.usuario.id);
  const ok = await conferirHash(String(ctx.body.pin || ''), u?.pin_hash, u?.pin_salt);
  if (!ok) {
    const falhas = (ctx.sessao.falhas_pin || 0) + 1;
    if (falhas >= 5) {
      await exec(ctx.db, 'DELETE FROM sessoes WHERE token_hash = ?', ctx.sessao.token_hash);
      ctx.cabecalhos['set-cookie'] = cookie(ctx, '', 0);
      erro(401, 'PIN errado 5 vezes. Faça login com a senha.');
    }
    await exec(ctx.db, 'UPDATE sessoes SET falhas_pin = ? WHERE token_hash = ?', falhas, ctx.sessao.token_hash);
    erro(400, `PIN incorreto. Restam ${5 - falhas} tentativas.`);
  }
  await exec(ctx.db, 'UPDATE sessoes SET bloqueada = 0, falhas_pin = 0, ultimo_uso = ? WHERE token_hash = ?',
    agora(), ctx.sessao.token_hash);
  return { ok: true };
});

rota('POST', 'logout', { permiteBloqueada: true }, async (ctx) => {
  await exec(ctx.db, 'DELETE FROM sessoes WHERE token_hash = ?', ctx.sessao.token_hash);
  ctx.cabecalhos['set-cookie'] = cookie(ctx, '', 0);
  return { ok: true };
});

rota('PUT', 'conta', TODOS, async (ctx) => {
  const b = ctx.body;
  const u = await um(ctx.db, 'SELECT * FROM usuarios WHERE id = ?', ctx.sessao.usuario.id);
  if (!(await conferirHash(String(b.senha_atual || ''), u.senha_hash, u.senha_salt))) erro(400, 'Senha atual incorreta.');
  if (b.senha_nova) {
    validarSenha(b.senha_nova);
    const s = await gerarHash(b.senha_nova);
    await exec(ctx.db, 'UPDATE usuarios SET senha_hash = ?, senha_salt = ? WHERE id = ?', s.hash, s.salt, u.id);
    // derruba as outras sessões deste usuário
    await exec(ctx.db, 'DELETE FROM sessoes WHERE usuario_id = ? AND token_hash <> ?', u.id, ctx.sessao.token_hash);
  }
  if (b.pin_novo) {
    validarPin(b.pin_novo);
    const p = await gerarHash(String(b.pin_novo), ITERACOES_PIN);
    await exec(ctx.db, 'UPDATE usuarios SET pin_hash = ?, pin_salt = ? WHERE id = ?', p.hash, p.salt, u.id);
  }
  return { ok: true };
});

// ---------------------------------------------------------------- loja e usuários

rota('GET', 'loja', TODOS, async (ctx) => lojaPublica(await lojaDaSessao(ctx)));

rota('PUT', 'loja', DONO, async (ctx) => {
  const b = ctx.body;
  const l = await lojaDaSessao(ctx);
  const nome = txt(b.nome ?? l.nome, 80);
  if (nome.length < 2) erro(400, 'Informe o nome da loja.');
  let slug = l.slug;
  if (b.slug !== undefined && slugify(b.slug) !== l.slug) {
    slug = slugify(b.slug);
    if (slug.length < 3 || SLUGS_RESERVADOS.has(slug)) erro(400, 'Endereço da loja inválido.');
    if (await um(ctx.db, 'SELECT 1 AS x FROM lojas WHERE slug = ? AND id <> ?', slug, l.id)) erro(409, 'Esse endereço já está em uso.');
  }
  const cor = /^#[0-9a-fA-F]{6}$/.test(b.cor || '') ? b.cor : l.cor;
  const logo = b.logo === '' ? null : (typeof b.logo === 'string' && b.logo.startsWith('/api/fotos/') ? b.logo : l.logo);
  const bool = (v, atual) => (v === undefined ? atual : v ? 1 : 0);
  await exec(ctx.db,
    `UPDATE lojas SET nome=?, slug=?, whatsapp=?, endereco=?, cidade=?, cor=?, logo=?, aceita_pedidos=?, faz_entrega=?,
     faz_retirada=?, taxa_entrega=?, pedido_minimo=?, horario=?, usa_mesas=?, taxa_servico_pct=?, setores=? WHERE id=?`,
    nome, slug, soDigitos(b.whatsapp ?? l.whatsapp).slice(0, 13) || null, txt(b.endereco ?? l.endereco, 160) || null,
    txt(b.cidade ?? l.cidade, 80) || null, cor, logo, bool(b.aceita_pedidos, l.aceita_pedidos),
    bool(b.faz_entrega, l.faz_entrega), bool(b.faz_retirada, l.faz_retirada),
    r2(num(b.taxa_entrega, { min: 0, max: 1000, padrao: l.taxa_entrega })),
    r2(num(b.pedido_minimo, { min: 0, max: 100000, padrao: l.pedido_minimo })),
    txt(b.horario ?? l.horario, 200) || null, bool(b.usa_mesas, l.usa_mesas),
    r2(num(b.taxa_servico_pct, { min: 0, max: 30, padrao: l.taxa_servico_pct ?? 10 })),
    b.setores === undefined ? l.setores : JSON.stringify(validarSetores(b.setores)?.length ? validarSetores(b.setores) : setoresDaLoja(l)), l.id);
  return lojaPublica(await lojaDaSessao(ctx));
});

// Escolha do ramo de atendimento (primeiro login do dono, ou troca em Ajustes)
rota('POST', 'loja/configurar', DONO, async (ctx) => {
  const seg = segmentoPorId(ctx.body.segmento);
  if (!seg) erro(400, 'Escolha o ramo de atendimento.');
  const modo = MODOS_TELA.includes(ctx.body.modo_tela) ? ctx.body.modo_tela : modoPadrao(seg.id);
  await exec(ctx.db, 'UPDATE lojas SET segmento = ?, modo_tela = ?, configurada = 1 WHERE id = ?', seg.id, modo, ctx.sessao.loja_id);
  const importados = ctx.body.importar_catalogo ? await importarCatalogo(ctx.db, ctx.sessao.loja_id, seg.id) : 0;
  return { loja: lojaPublica(await lojaDaSessao(ctx)), importados };
});

rota('GET', 'usuarios', DONO, async (ctx) => ({
  usuarios: await todos(ctx.db,
    'SELECT id, nome, email, papel, ativo, criado_em FROM usuarios WHERE loja_id = ? ORDER BY ativo DESC, nome',
    ctx.sessao.loja_id),
}));

const PAPEIS = ['dono', 'gerente', 'caixa', 'garcom'];

rota('POST', 'usuarios', DONO, async (ctx) => {
  const b = ctx.body;
  const nome = txt(b.nome, 80);
  const email = txt(b.email, 120).toLowerCase();
  const papel = PAPEIS.includes(b.papel) ? b.papel : 'caixa';
  if (nome.length < 2) erro(400, 'Informe o nome.');
  if (!emailValido(email)) erro(400, 'E-mail inválido.');
  validarSenha(b.senha);
  validarPin(b.pin);
  if (await um(ctx.db, 'SELECT 1 AS x FROM usuarios WHERE email = ?', email)) erro(409, 'Este e-mail já está em uso.');
  const s = await gerarHash(b.senha);
  const p = await gerarHash(String(b.pin), ITERACOES_PIN);
  await exec(ctx.db,
    `INSERT INTO usuarios (loja_id, nome, email, senha_hash, senha_salt, pin_hash, pin_salt, papel, criado_em)
     VALUES (?,?,?,?,?,?,?,?,?)`, ctx.sessao.loja_id, nome, email, s.hash, s.salt, p.hash, p.salt, papel, agora());
  return { ok: true };
});

rota('PUT', 'usuarios/:id', DONO, async (ctx) => {
  const id = Number(ctx.params.id);
  const b = ctx.body;
  const u = await um(ctx.db, 'SELECT * FROM usuarios WHERE id = ? AND loja_id = ?', id, ctx.sessao.loja_id);
  if (!u) erro(404, 'Usuário não encontrado.');
  const proprio = id === ctx.sessao.usuario.id;
  const papel = proprio ? u.papel : (PAPEIS.includes(b.papel) ? b.papel : u.papel);
  const ativo = proprio ? 1 : (b.ativo === undefined ? u.ativo : (b.ativo ? 1 : 0));
  await exec(ctx.db, 'UPDATE usuarios SET nome = ?, papel = ?, ativo = ? WHERE id = ?',
    txt(b.nome ?? u.nome, 80) || u.nome, papel, ativo, id);
  if (b.senha) {
    validarSenha(b.senha);
    const s = await gerarHash(b.senha);
    await exec(ctx.db, 'UPDATE usuarios SET senha_hash = ?, senha_salt = ? WHERE id = ?', s.hash, s.salt, id);
  }
  if (b.pin) {
    validarPin(b.pin);
    const p = await gerarHash(String(b.pin), ITERACOES_PIN);
    await exec(ctx.db, 'UPDATE usuarios SET pin_hash = ?, pin_salt = ? WHERE id = ?', p.hash, p.salt, id);
  }
  if (!ativo || b.senha) await exec(ctx.db, 'DELETE FROM sessoes WHERE usuario_id = ?', id);
  return { ok: true };
});

// ---------------------------------------------------------------- catálogo

async function importarCatalogo(db, lojaId, segmentoId) {
  const seg = segmentoPorId(segmentoId);
  if (!seg) erro(400, 'Segmento inválido.');
  const t = agora();
  const existentes = await todos(db, 'SELECT id, nome FROM categorias WHERE loja_id = ? AND ativo = 1', lojaId);
  const porNome = new Map(existentes.map((c) => [c.nome.toLowerCase(), c.id]));
  const ordemBase = existentes.length;
  const novas = seg.categorias.filter((c) => !porNome.has(c.nome.toLowerCase()));
  if (novas.length) {
    await db.batch(novas.map((c, i) => db.prepare(
      'INSERT INTO categorias (loja_id, nome, icone, ordem) VALUES (?,?,?,?)').bind(lojaId, c.nome, c.icone || null, ordemBase + i)));
  }
  const cats = await todos(db, 'SELECT id, nome FROM categorias WHERE loja_id = ? AND ativo = 1', lojaId);
  const idCat = new Map(cats.map((c) => [c.nome.toLowerCase(), c.id]));
  const jaTem = new Set((await todos(db, 'SELECT lower(nome) AS n FROM produtos WHERE loja_id = ? AND ativo = 1', lojaId)).map((p) => p.n));
  // Os produtos do modelo entram sem controle de estoque (estoque ainda não foi contado).
  // O controle liga sozinho na primeira entrada de estoque do produto.
  const stmts = [];
  for (const c of seg.categorias) {
    for (const [nome, unidade, preco, descricao, adicionais] of c.produtos) {
      if (jaTem.has(nome.toLowerCase())) continue;
      stmts.push(db.prepare(
        `INSERT INTO produtos (loja_id, categoria_id, nome, descricao, unidade, preco, controla_estoque, adicionais, setor, criado_em, atualizado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(lojaId, idCat.get(c.nome.toLowerCase()) || null, nome, descricao || null, unidade, preco,
        0, adicionais ? JSON.stringify(adicionais) : null, c.estoque === false ? 'cozinha' : null, t, t));
    }
  }
  if (stmts.length) await db.batch(stmts);
  return stmts.length;
}

rota('POST', 'catalogo/importar', GESTAO, async (ctx) => ({
  importados: await importarCatalogo(ctx.db, ctx.sessao.loja_id, ctx.body.segmento),
}));

rota('GET', 'categorias', TODOS, async (ctx) => ({
  categorias: await todos(ctx.db, 'SELECT id, nome, icone, ordem FROM categorias WHERE loja_id = ? AND ativo = 1 ORDER BY ordem, nome', ctx.sessao.loja_id),
}));

rota('POST', 'categorias', GESTAO, async (ctx) => {
  const nome = txt(ctx.body.nome, 60);
  if (nome.length < 1) erro(400, 'Informe o nome da categoria.');
  const m = await um(ctx.db, 'SELECT COALESCE(MAX(ordem),0)+1 AS o FROM categorias WHERE loja_id = ?', ctx.sessao.loja_id);
  const r = await exec(ctx.db, 'INSERT INTO categorias (loja_id, nome, icone, ordem) VALUES (?,?,?,?)',
    ctx.sessao.loja_id, nome, txt(ctx.body.icone, 8) || null, m.o);
  return { id: r.meta.last_row_id };
});

rota('PUT', 'categorias/:id', GESTAO, async (ctx) => {
  const c = await um(ctx.db, 'SELECT * FROM categorias WHERE id = ? AND loja_id = ? AND ativo = 1', Number(ctx.params.id), ctx.sessao.loja_id);
  if (!c) erro(404, 'Categoria não encontrada.');
  await exec(ctx.db, 'UPDATE categorias SET nome = ?, icone = ?, ordem = ? WHERE id = ?',
    txt(ctx.body.nome ?? c.nome, 60) || c.nome, ctx.body.icone !== undefined ? (txt(ctx.body.icone, 8) || null) : c.icone,
    num(ctx.body.ordem, { min: 0, max: 9999, padrao: c.ordem }), c.id);
  return { ok: true };
});

rota('DELETE', 'categorias/:id', GESTAO, async (ctx) => {
  const id = Number(ctx.params.id);
  await ctx.db.batch([
    ctx.db.prepare('UPDATE categorias SET ativo = 0 WHERE id = ? AND loja_id = ?').bind(id, ctx.sessao.loja_id),
    ctx.db.prepare('UPDATE produtos SET categoria_id = NULL WHERE categoria_id = ? AND loja_id = ?').bind(id, ctx.sessao.loja_id),
  ]);
  return { ok: true };
});

function formatarProduto(p) {
  return {
    ...p, controla_estoque: !!p.controla_estoque, online: !!p.online, ativo: !!p.ativo,
    adicionais: jsonSeguro(p.adicionais, []),
  };
}

rota('GET', 'produtos', TODOS, async (ctx) => ({
  produtos: (await todos(ctx.db,
    `SELECT id, categoria_id, nome, descricao, unidade, preco, custo, controla_estoque, estoque, estoque_minimo,
     codigo_barras, foto, adicionais, online, ativo, setor, atualizado_em FROM produtos WHERE loja_id = ? AND ativo = 1 ORDER BY nome`,
    ctx.sessao.loja_id)).map(formatarProduto),
}));

const SETOR_VALIDO = /^[a-z0-9-]{1,30}$/;

async function validarProduto(ctx, b, atual = {}) {
  const nome = txt(b.nome ?? atual.nome, 120);
  if (nome.length < 1) erro(400, 'Informe o nome do produto.');
  const unidade = UNIDADES[b.unidade] ? b.unidade : (atual.unidade || 'un');
  let categoria = b.categoria_id === undefined ? atual.categoria_id : (b.categoria_id ? Number(b.categoria_id) : null);
  if (categoria) {
    const c = await um(ctx.db, 'SELECT 1 AS x FROM categorias WHERE id = ? AND loja_id = ? AND ativo = 1', categoria, ctx.sessao.loja_id);
    if (!c) categoria = null;
  }
  const barras = b.codigo_barras === undefined ? atual.codigo_barras : (txt(b.codigo_barras, 50) || null);
  if (barras) {
    const dup = await um(ctx.db, 'SELECT nome FROM produtos WHERE loja_id = ? AND codigo_barras = ? AND ativo = 1 AND id <> ?',
      ctx.sessao.loja_id, barras, atual.id || 0);
    if (dup) erro(409, `Esse código de barras já está no produto "${dup.nome}".`);
  }
  let adicionais = atual.adicionais ?? null;
  if (b.adicionais !== undefined) {
    const lista = Array.isArray(b.adicionais) ? b.adicionais.slice(0, 30) : [];
    const limpos = lista.map((a) => ({ nome: txt(a?.nome, 40), preco: r2(num(a?.preco, { min: 0, max: 10000, padrao: 0 })) }))
      .filter((a) => a.nome);
    adicionais = limpos.length ? JSON.stringify(limpos) : null;
  }
  let foto = atual.foto ?? null;
  if (b.foto !== undefined) foto = typeof b.foto === 'string' && b.foto.startsWith('/api/fotos/') ? b.foto.slice(0, 200) : null;
  const bool = (v, a, padrao) => (v === undefined ? (a ?? padrao) : v ? 1 : 0);
  return {
    nome, unidade, categoria_id: categoria, codigo_barras: barras, adicionais, foto,
    descricao: b.descricao === undefined ? atual.descricao ?? null : (txt(b.descricao, 500) || null),
    preco: r2(num(b.preco, { min: 0, max: 1e7, padrao: atual.preco ?? 0 })),
    custo: r2(num(b.custo, { min: 0, max: 1e7, padrao: atual.custo ?? 0 })),
    controla_estoque: bool(b.controla_estoque, atual.controla_estoque, 1),
    estoque_minimo: r3(num(b.estoque_minimo, { min: 0, max: 1e9, padrao: atual.estoque_minimo ?? 0 })),
    online: bool(b.online, atual.online, 1),
    setor: b.setor === undefined ? (atual.setor ?? null) : (b.setor && SETOR_VALIDO.test(b.setor) && b.setor !== SETOR_CAIXA ? b.setor : null),
  };
}

rota('POST', 'produtos', GESTAO, async (ctx) => {
  const p = await validarProduto(ctx, ctx.body);
  const t = agora();
  const inicial = r3(num(ctx.body.estoque, { min: -1e9, max: 1e9, padrao: 0 }));
  const r = await exec(ctx.db,
    `INSERT INTO produtos (loja_id, categoria_id, nome, descricao, unidade, preco, custo, controla_estoque, estoque,
     estoque_minimo, codigo_barras, foto, adicionais, online, setor, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ctx.sessao.loja_id, p.categoria_id, p.nome, p.descricao, p.unidade, p.preco, p.custo, p.controla_estoque, inicial,
    p.estoque_minimo, p.codigo_barras, p.foto, p.adicionais, p.online, p.setor, t, t);
  const id = r.meta.last_row_id;
  if (inicial && p.controla_estoque) {
    await exec(ctx.db, `INSERT INTO estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo, referencia, usuario_id, criado_em)
      VALUES (?,?,?,?,?,?,?,?)`, ctx.sessao.loja_id, id, 'entrada', inicial, inicial, 'Estoque inicial', ctx.sessao.usuario.id, t);
  }
  return { id };
});

rota('PUT', 'produtos/:id', GESTAO, async (ctx) => {
  const atual = await um(ctx.db, 'SELECT * FROM produtos WHERE id = ? AND loja_id = ? AND ativo = 1', Number(ctx.params.id), ctx.sessao.loja_id);
  if (!atual) erro(404, 'Produto não encontrado.');
  const p = await validarProduto(ctx, ctx.body, atual);
  await exec(ctx.db,
    `UPDATE produtos SET categoria_id=?, nome=?, descricao=?, unidade=?, preco=?, custo=?, controla_estoque=?, estoque_minimo=?,
     codigo_barras=?, foto=?, adicionais=?, online=?, setor=?, atualizado_em=? WHERE id=?`,
    p.categoria_id, p.nome, p.descricao, p.unidade, p.preco, p.custo, p.controla_estoque, p.estoque_minimo,
    p.codigo_barras, p.foto, p.adicionais, p.online, p.setor, agora(), atual.id);
  if (atual.foto && atual.foto !== p.foto) await apagarFoto(ctx, atual.foto);
  return { ok: true };
});

rota('DELETE', 'produtos/:id', GESTAO, async (ctx) => {
  await exec(ctx.db, 'UPDATE produtos SET ativo = 0, codigo_barras = NULL, atualizado_em = ? WHERE id = ? AND loja_id = ?',
    agora(), Number(ctx.params.id), ctx.sessao.loja_id);
  return { ok: true };
});

rota('POST', 'produtos/:id/estoque', GESTAO, async (ctx) => {
  const p = await um(ctx.db, 'SELECT * FROM produtos WHERE id = ? AND loja_id = ? AND ativo = 1', Number(ctx.params.id), ctx.sessao.loja_id);
  if (!p) erro(404, 'Produto não encontrado.');
  const tipo = ctx.body.tipo;
  const q = r3(num(ctx.body.quantidade, { min: -1e9, max: 1e9, padrao: null }));
  if (q === null) erro(400, 'Informe a quantidade.');
  let delta;
  if (tipo === 'entrada') { if (q <= 0) erro(400, 'A entrada precisa ser maior que zero.'); delta = q; }
  else if (tipo === 'saida') { if (q <= 0) erro(400, 'A saída precisa ser maior que zero.'); delta = -q; }
  else if (tipo === 'ajuste') delta = r3(q - p.estoque);
  else erro(400, 'Tipo de movimentação inválido.');
  const t = agora();
  const novo = r3(p.estoque + delta);
  const motivo = txt(ctx.body.motivo, 120) || null;
  const custo = num(ctx.body.custo, { min: 0, max: 1e7, padrao: null });
  await ctx.db.batch([
    ctx.db.prepare('UPDATE produtos SET estoque = ?, controla_estoque = 1, custo = COALESCE(?, custo), atualizado_em = ? WHERE id = ?')
      .bind(novo, tipo === 'entrada' && custo !== null ? r2(custo) : null, t, p.id),
    ctx.db.prepare(`INSERT INTO estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo, referencia, usuario_id, criado_em)
      VALUES (?,?,?,?,?,?,?,?)`).bind(ctx.sessao.loja_id, p.id, tipo === 'saida' ? 'perda' : tipo, delta, novo, motivo, ctx.sessao.usuario.id, t),
  ]);
  return { estoque: novo };
});

rota('GET', 'produtos/:id/movimentos', GESTAO, async (ctx) => ({
  movimentos: await todos(ctx.db,
    `SELECT m.tipo, m.quantidade, m.saldo, m.referencia, m.criado_em, u.nome AS usuario FROM estoque_movimentos m
     LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.loja_id = ? AND m.produto_id = ? ORDER BY m.id DESC LIMIT 50`,
    ctx.sessao.loja_id, Number(ctx.params.id)),
}));

// ---------------------------------------------------------------- fotos

const TIPOS_IMG = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

function confereAssinatura(bytes, tipo) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (tipo === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (tipo === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8;
  if (tipo === 'image/webp') return b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45;
  return false;
}

rota('POST', 'fotos', { papeis: ['dono', 'gerente'], corpoBruto: true }, async (ctx) => {
  if (!ctx.fotos) erro(503, 'O armazenamento de fotos ainda não foi configurado.');
  const tipo = (ctx.req.headers.get('content-type') || '').split(';')[0].trim();
  if (!TIPOS_IMG[tipo]) erro(415, 'Envie uma imagem WEBP, JPG ou PNG.');
  const bytes = await ctx.req.arrayBuffer();
  if (bytes.byteLength > 1.5 * 1024 * 1024) erro(413, 'Imagem grande demais (máx. 1,5 MB).');
  if (!confereAssinatura(bytes, tipo)) erro(415, 'Arquivo de imagem inválido.');
  const chave = `l${ctx.sessao.loja_id}/${tokenAleatorio().slice(0, 20)}.${TIPOS_IMG[tipo]}`;
  await ctx.fotos.put(chave, bytes, tipo);
  return { url: `/api/fotos/${chave}` };
});

async function apagarFoto(ctx, url) {
  if (!ctx.fotos || !url) return;
  const chave = url.replace('/api/fotos/', '');
  if (!chave.startsWith(`l${ctx.sessao.loja_id}/`)) return;
  try { await ctx.fotos.delete(chave); } catch (e) { console.error('Falha ao apagar foto', e); }
}

rota('GET', 'fotos/*', PUBLICO, async (ctx) => {
  const chave = ctx.params['*'];
  if (!ctx.fotos || !/^l\d+\/[A-Za-z0-9_-]+\.(webp|jpg|png)$/.test(chave)) erro(404, 'Foto não encontrada.');
  const o = await ctx.fotos.get(chave);
  if (!o) erro(404, 'Foto não encontrada.');
  return new Response(o.body, {
    headers: { 'content-type': o.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
});

// ---------------------------------------------------------------- vendas

// Calcula os itens a partir do banco (nunca confia em preço vindo do navegador).
async function calcularItens(db, lojaId, itensEntrada, { publico = false } = {}) {
  if (!Array.isArray(itensEntrada) || !itensEntrada.length) erro(400, 'Adicione pelo menos um item.');
  if (itensEntrada.length > 200) erro(400, 'Itens demais numa venda.');
  const ids = [...new Set(itensEntrada.map((i) => Number(i.produto_id)).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) erro(400, 'Itens inválidos.');
  const prods = await todos(db,
    `SELECT * FROM produtos WHERE loja_id = ? AND ativo = 1 AND id IN (${ids.map(() => '?').join(',')})`, lojaId, ...ids);
  const mapa = new Map(prods.map((p) => [p.id, p]));
  const linhas = [];
  for (const it of itensEntrada) {
    const p = mapa.get(Number(it.produto_id));
    if (!p) erro(409, 'Um dos produtos não está mais disponível. Atualize a página.');
    if (publico && !p.online) erro(409, `"${p.nome}" não está disponível na loja online.`);
    const fracionada = UNIDADES[p.unidade]?.fracionada;
    let q = num(it.quantidade, { min: 0, max: 100000, padrao: 0 });
    q = fracionada ? r3(q) : Math.round(q);
    if (!(q > 0)) erro(400, `Quantidade inválida para "${p.nome}".`);
    const lista = jsonSeguro(p.adicionais, []);
    const escolhidos = Array.isArray(it.adicionais)
      ? [...new Set(it.adicionais.map(Number))].filter((i) => Number.isInteger(i) && lista[i]).map((i) => lista[i])
      : [];
    const unit = r2(p.preco + escolhidos.reduce((s, a) => s + (a.preco || 0), 0));
    linhas.push({
      produto: p, produto_id: p.id, nome: p.nome, unidade: p.unidade, quantidade: q, preco_unit: unit, setor: p.setor || null,
      custo_unit: p.custo || 0, adicionais: escolhidos.length ? JSON.stringify(escolhidos) : null,
      observacao: txt(it.observacao, 140) || null, total: r2(unit * q),
    });
  }
  if (publico) {
    // na loja online não deixa pedir mais do que tem em estoque
    const somaPorProduto = new Map();
    for (const l of linhas) somaPorProduto.set(l.produto_id, (somaPorProduto.get(l.produto_id) || 0) + l.quantidade);
    for (const [id, q] of somaPorProduto) {
      const p = mapa.get(id);
      if (p.controla_estoque && p.estoque < q) erro(409, `"${p.nome}" tem só ${p.estoque} ${p.unidade} disponível.`);
    }
  }
  const subtotal = r2(linhas.reduce((s, l) => s + l.total, 0));
  const custo = r2(linhas.reduce((s, l) => s + l.quantidade * l.custo_unit, 0));
  return { linhas, subtotal, custo };
}

// Gera os comandos que movimentam o estoque de uma venda (sinal -1 baixa, +1 devolve).
function comandosEstoque(db, lojaId, itens, sinal, tipo, referencia, usuarioId, t) {
  const soma = new Map();
  for (const i of itens) if (i.produto_id) soma.set(i.produto_id, (soma.get(i.produto_id) || 0) + i.quantidade);
  const cmds = [];
  for (const [pid, q] of soma) {
    const delta = r3(sinal * q);
    cmds.push(db.prepare(
      'UPDATE produtos SET estoque = ROUND(estoque + ?, 3), atualizado_em = ? WHERE id = ? AND loja_id = ? AND controla_estoque = 1'
    ).bind(delta, t, pid, lojaId));
    cmds.push(db.prepare(
      `INSERT INTO estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo, referencia, usuario_id, criado_em)
       SELECT ?, id, ?, ?, estoque, ?, ?, ? FROM produtos WHERE id = ? AND loja_id = ? AND controla_estoque = 1`
    ).bind(lojaId, tipo, delta, referencia, usuarioId, t, pid, lojaId));
  }
  return cmds;
}

// Itens com setor (cozinha/bar) entram como "pendente" e aparecem na tela da cozinha.
function comandosItens(db, lojaId, uuid, linhas, t, usuarioId = null) {
  return linhas.map((l) => db.prepare(
    `INSERT INTO venda_itens (venda_id, loja_id, produto_id, nome, unidade, quantidade, preco_unit, custo_unit, adicionais, observacao, total,
       setor, status_preparo, enviado_em, usuario_id)
     VALUES ((SELECT id FROM vendas WHERE uuid = ?),?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(uuid, lojaId, l.produto_id, l.nome, l.unidade, l.quantidade, l.preco_unit, l.custo_unit, l.adicionais, l.observacao, l.total,
    l.setor, l.setor ? 'pendente' : null, t, usuarioId));
}

function comandoPagamento(db, lojaId, uuid, p, caixaId, usuarioId, t) {
  return db.prepare(
    `INSERT INTO venda_pagamentos (venda_id, loja_id, forma, valor, recebido, troco, caixa_id, usuario_id, criado_em)
     VALUES ((SELECT id FROM vendas WHERE uuid = ?),?,?,?,?,?,?,?,?)`
  ).bind(uuid, lojaId, p.forma, p.valor, p.recebido ?? p.valor, p.troco || 0, caixaId, usuarioId, t);
}

// Valida a lista de pagamentos. Só dinheiro pode passar do total (vira troco).
function normalizarPagamentos(lista, total) {
  if (!Array.isArray(lista) || !lista.length) erro(400, 'Informe o pagamento.');
  const pags = lista.slice(0, 10).map((p) => {
    if (!FORMAS_PAGAMENTO.includes(p?.forma)) erro(400, 'Forma de pagamento inválida.');
    const valor = r2(num(p.valor, { min: 0, max: 1e7, padrao: 0 }));
    return { forma: p.forma, valor, recebido: valor, troco: 0 };
  }).filter((p) => p.valor > 0);
  const soma = r2(pags.reduce((s, p) => s + p.valor, 0));
  if (soma < total - 0.009) erro(400, `Falta receber R$ ${(total - soma).toFixed(2).replace('.', ',')}.`);
  let sobra = r2(soma - total);
  if (sobra > 0) {
    const dinheiro = [...pags].reverse().find((p) => p.forma === 'dinheiro' && p.valor >= sobra);
    if (!dinheiro) erro(400, 'O valor pago passou do total. Só o pagamento em dinheiro pode ter troco.');
    dinheiro.troco = sobra;
    dinheiro.valor = r2(dinheiro.valor - sobra);
  }
  return { pags, troco: sobra, recebido: soma };
}

function comandoRecalcular(db, vendaId) {
  return db.prepare(
    `UPDATE vendas SET
       subtotal = COALESCE((SELECT SUM(total) FROM venda_itens WHERE venda_id = ? AND cancelado = 0), 0),
       custo_total = COALESCE((SELECT SUM(quantidade * custo_unit) FROM venda_itens WHERE venda_id = ? AND cancelado = 0), 0),
       total = ROUND(COALESCE((SELECT SUM(total) FROM venda_itens WHERE venda_id = ? AND cancelado = 0), 0) - desconto + taxa_servico, 2)
     WHERE id = ?`
  ).bind(vendaId, vendaId, vendaId, vendaId);
}

async function caixaAberto(db, lojaId) {
  return um(db, 'SELECT * FROM caixas WHERE loja_id = ? AND fechado_em IS NULL ORDER BY id DESC LIMIT 1', lojaId);
}

const UUID_OK = /^[A-Za-z0-9-]{8,64}$/;

rota('POST', 'vendas', FECHA_CONTA, async (ctx) => {
  const b = ctx.body;
  const lojaId = ctx.sessao.loja_id;
  if (!UUID_OK.test(b.uuid || '')) erro(400, 'Identificador da venda inválido.');
  const existente = await um(ctx.db, 'SELECT id, loja_id, total, troco, status FROM vendas WHERE uuid = ?', b.uuid);
  if (existente) {
    if (existente.loja_id !== lojaId) erro(409, 'Identificador repetido.');
    return { id: existente.id, total: existente.total, troco: existente.troco, repetida: true };
  }
  const { linhas, subtotal, custo } = await calcularItens(ctx.db, lojaId, b.itens);
  const desconto = r2(num(b.desconto, { min: 0, max: subtotal, padrao: 0 }));
  const total = r2(subtotal - desconto);
  const forma = FORMAS_PAGAMENTO.includes(b.forma_pagamento) ? b.forma_pagamento : erro(400, 'Escolha a forma de pagamento.');
  let valorPago = total;
  let troco = 0;
  if (forma === 'dinheiro') {
    valorPago = r2(num(b.valor_pago, { min: 0, max: 1e7, padrao: total }));
    if (valorPago < total) erro(400, 'O valor recebido é menor que o total.');
    troco = r2(valorPago - total);
  }
  const offline = !!b.offline;
  const caixa = await caixaAberto(ctx.db, lojaId);
  if (!caixa && !offline) erro(409, 'Abra o caixa antes de vender.', { caixa_fechado: true });
  let quando = agora();
  if (offline && b.criado_em) {
    const d = Date.parse(b.criado_em);
    if (Number.isFinite(d) && d <= Date.now() + 60000 && d >= Date.now() - 7 * 86400000) quando = new Date(d).toISOString();
  }
  const u = ctx.sessao.usuario.id;
  await ctx.db.batch([
    ctx.db.prepare(
      `INSERT INTO vendas (loja_id, uuid, origem, status, caixa_id, usuario_id, cliente_nome, cliente_telefone, subtotal, desconto,
       total, custo_total, forma_pagamento, valor_pago, troco, observacao, estoque_baixado, offline, criado_em, concluido_em)
       VALUES (?,?,'balcao','concluida',?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`
    ).bind(lojaId, b.uuid, caixa?.id || null, u, txt(b.cliente_nome, 80) || null, soDigitos(b.cliente_telefone).slice(0, 13) || null,
      subtotal, desconto, total, custo, forma, valorPago, troco, txt(b.observacao, 300) || null, offline ? 1 : 0, quando, quando),
    ...comandosItens(ctx.db, lojaId, b.uuid, linhas, quando, u),
    ...comandosEstoque(ctx.db, lojaId, linhas, -1, 'venda', `Venda ${b.uuid.slice(0, 8)}`, u, quando),
    comandoPagamento(ctx.db, lojaId, b.uuid, { forma, valor: total, recebido: valorPago, troco }, caixa?.id || null, u, quando),
  ]);
  const v = await um(ctx.db, 'SELECT id FROM vendas WHERE uuid = ?', b.uuid);
  if (!offline) await enfileirarProducao(ctx.db, await lojaDaSessao(ctx), v.id, linhas, ctx.sessao.usuario.nome.split(' ')[0]).catch(() => 0);
  return { id: v.id, total, troco, subtotal, desconto };
});

rota('GET', 'vendas', FECHA_CONTA, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const sp = ctx.url.searchParams;
  const p = periodo(sp.get('periodo') || 'hoje', loja.fuso_minutos, sp.get('de'), sp.get('ate'));
  const origem = ['balcao', 'online', 'mesa'].includes(sp.get('origem')) ? sp.get('origem') : null;
  const vendas = await todos(ctx.db,
    `SELECT v.id, v.origem, v.status, v.total, v.forma_pagamento, v.cliente_nome, v.criado_em, v.concluido_em, v.offline,
       v.comanda, u.nome AS usuario, (SELECT COUNT(*) FROM venda_itens i WHERE i.venda_id = v.id AND i.cancelado = 0) AS itens
     FROM vendas v LEFT JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.loja_id = ? AND v.criado_em >= ? AND v.criado_em < ? AND v.status <> 'aberta' ${origem ? 'AND v.origem = ?' : ''}
     ORDER BY v.id DESC LIMIT 200`, loja.id, p.ini, p.fim, ...(origem ? [origem] : []));
  return { vendas };
});

rota('GET', 'vendas/:id', FECHA_CONTA, async (ctx) => {
  const v = await um(ctx.db,
    `SELECT v.*, u.nome AS usuario FROM vendas v LEFT JOIN usuarios u ON u.id = v.usuario_id WHERE v.id = ? AND v.loja_id = ?`,
    Number(ctx.params.id), ctx.sessao.loja_id);
  if (!v) erro(404, 'Venda não encontrada.');
  const [itens, pagamentos] = await Promise.all([
    todos(ctx.db, 'SELECT * FROM venda_itens WHERE venda_id = ? ORDER BY id', v.id),
    todos(ctx.db, 'SELECT forma, valor, recebido, troco FROM venda_pagamentos WHERE venda_id = ? ORDER BY id', v.id),
  ]);
  return { venda: v, itens: itens.map((i) => ({ ...i, adicionais: jsonSeguro(i.adicionais, []) })), pagamentos };
});

async function cancelarVenda(ctx, v, motivo) {
  if (v.status === 'cancelada') erro(409, 'Essa venda já está cancelada.');
  const t = agora();
  const cmds = [ctx.db.prepare(
    `UPDATE vendas SET status = 'cancelada', cancelado_em = ?, estoque_baixado = 0,
     observacao = TRIM(COALESCE(observacao,'') || ' ' || ?) WHERE id = ?`
  ).bind(t, motivo ? `[Cancelada: ${motivo}]` : '[Cancelada]', v.id)];
  if (v.estoque_baixado) {
    const itens = await todos(ctx.db, 'SELECT produto_id, quantidade FROM venda_itens WHERE venda_id = ? AND cancelado = 0', v.id);
    cmds.push(...comandosEstoque(ctx.db, v.loja_id, itens, +1, 'cancelamento', `Cancelamento #${v.id}`, ctx.sessao.usuario.id, t));
  }
  await ctx.db.batch(cmds);
}

rota('POST', 'vendas/:id/cancelar', GESTAO, async (ctx) => {
  const v = await um(ctx.db, 'SELECT * FROM vendas WHERE id = ? AND loja_id = ?', Number(ctx.params.id), ctx.sessao.loja_id);
  if (!v) erro(404, 'Venda não encontrada.');
  await cancelarVenda(ctx, v, txt(ctx.body.motivo, 120));
  return { ok: true };
});

// ---------------------------------------------------------------- pedidos online (painel)

rota('GET', 'pedidos', TODOS, async (ctx) => {
  const abertos = ctx.url.searchParams.get('todos') !== '1';
  const pedidos = await todos(ctx.db,
    `SELECT * FROM vendas WHERE loja_id = ? AND origem = 'online'
     ${abertos ? "AND status IN ('novo','aceito','pronto')" : "AND criado_em >= ?"}
     ORDER BY id DESC LIMIT 100`,
    ctx.sessao.loja_id, ...(abertos ? [] : [new Date(Date.now() - 2 * 86400000).toISOString()]));
  const ids = pedidos.map((p) => p.id);
  const itens = ids.length
    ? await todos(ctx.db, `SELECT * FROM venda_itens WHERE venda_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ...ids)
    : [];
  const porVenda = new Map();
  for (const i of itens) {
    if (!porVenda.has(i.venda_id)) porVenda.set(i.venda_id, []);
    porVenda.get(i.venda_id).push({ ...i, adicionais: jsonSeguro(i.adicionais, []) });
  }
  return { pedidos: pedidos.map((p) => ({ ...p, itens: porVenda.get(p.id) || [] })) };
});

const TRANSICOES = {
  novo: ['aceito', 'concluida', 'cancelada'],
  aceito: ['pronto', 'concluida', 'cancelada'],
  pronto: ['concluida', 'cancelada'],
  concluida: ['cancelada'],
};

rota('POST', 'pedidos/:id/status', FECHA_CONTA, async (ctx) => {
  const v = await um(ctx.db, "SELECT * FROM vendas WHERE id = ? AND loja_id = ? AND origem = 'online'", Number(ctx.params.id), ctx.sessao.loja_id);
  if (!v) erro(404, 'Pedido não encontrado.');
  const novo = ctx.body.status;
  if (!(TRANSICOES[v.status] || []).includes(novo)) erro(409, 'Não dá para mudar o pedido para esse status.');
  if (novo === 'cancelada') {
    if (v.status === 'concluida' && ctx.sessao.usuario.papel === 'caixa') erro(403, 'Só o dono ou gerente cancela pedido concluído.');
    await cancelarVenda(ctx, v, txt(ctx.body.motivo, 120));
    return { ok: true };
  }
  const t = agora();
  const u = ctx.sessao.usuario.id;
  const cmds = [];
  if (!v.estoque_baixado) {
    const itens = await todos(ctx.db, 'SELECT produto_id, quantidade FROM venda_itens WHERE venda_id = ?', v.id);
    cmds.push(...comandosEstoque(ctx.db, v.loja_id, itens, -1, 'venda', `Pedido online #${v.id}`, u, t));
  }
  if (novo === 'concluida') {
    const caixa = await caixaAberto(ctx.db, v.loja_id);
    const forma = FORMAS_PAGAMENTO.includes(ctx.body.forma_pagamento) ? ctx.body.forma_pagamento : (v.forma_pagamento || 'outro');
    cmds.unshift(ctx.db.prepare(
      `UPDATE vendas SET status = 'concluida', concluido_em = ?, caixa_id = ?, forma_pagamento = ?, usuario_id = COALESCE(usuario_id, ?),
       estoque_baixado = 1 WHERE id = ?`).bind(t, caixa?.id || null, forma, u, v.id));
    cmds.push(comandoPagamento(ctx.db, v.loja_id, v.uuid, { forma, valor: v.total, recebido: v.valor_pago ?? v.total, troco: v.troco || 0 },
      caixa?.id || null, u, t));
  } else {
    cmds.unshift(ctx.db.prepare('UPDATE vendas SET status = ?, usuario_id = COALESCE(usuario_id, ?), estoque_baixado = 1 WHERE id = ?')
      .bind(novo, u, v.id));
  }
  if (novo === 'aceito') {
    const itens = await todos(ctx.db, 'SELECT * FROM venda_itens WHERE venda_id = ? AND cancelado = 0 AND setor IS NOT NULL', v.id);
    await ctx.db.batch(cmds);
    await enfileirarProducao(ctx.db, await lojaDaSessao(ctx), v.id, itens, null).catch(() => 0);
    return { ok: true };
  }
  if (novo === 'pronto' || novo === 'concluida') {
    // pedido marcado como pronto na tela de pedidos sai da tela da cozinha
    cmds.push(ctx.db.prepare(`UPDATE venda_itens SET status_preparo = 'pronto', pronto_em = ? WHERE venda_id = ?
                              AND status_preparo IN ('pendente','preparando')`).bind(t, v.id));
  }
  await ctx.db.batch(cmds);
  return { ok: true };
});

// ---------------------------------------------------------------- mesas e comandas

const SQL_RESUMO_COMANDA = `
  (SELECT COUNT(*) FROM venda_itens i WHERE i.venda_id = v.id AND i.cancelado = 0) AS itens,
  (SELECT COUNT(*) FROM venda_itens i WHERE i.venda_id = v.id AND i.cancelado = 0 AND i.status_preparo IN ('pendente','preparando')) AS na_cozinha,
  (SELECT COUNT(*) FROM venda_itens i WHERE i.venda_id = v.id AND i.cancelado = 0 AND i.status_preparo = 'pronto') AS prontos`;

rota('GET', 'mesas', TODOS, async (ctx) => {
  const lojaId = ctx.sessao.loja_id;
  const [mesas, avulsas] = await ctx.db.batch([
    ctx.db.prepare(`SELECT m.id, m.nome, m.ordem, v.id AS comanda_id, v.total, v.subtotal, v.criado_em AS aberta_em, v.pessoas,
                      ${SQL_RESUMO_COMANDA}
                    FROM mesas m LEFT JOIN vendas v ON v.mesa_id = m.id AND v.status = 'aberta' AND v.loja_id = m.loja_id
                    WHERE m.loja_id = ? AND m.ativo = 1 ORDER BY m.ordem, m.id`).bind(lojaId),
    ctx.db.prepare(`SELECT v.id AS comanda_id, v.comanda AS nome, v.total, v.subtotal, v.criado_em AS aberta_em, v.pessoas, ${SQL_RESUMO_COMANDA}
                    FROM vendas v WHERE v.loja_id = ? AND v.status = 'aberta' AND v.origem = 'mesa' AND v.mesa_id IS NULL
                    ORDER BY v.id`).bind(lojaId),
  ]);
  return { mesas: mesas.results, avulsas: avulsas.results };
});

rota('POST', 'mesas/gerar', GESTAO, async (ctx) => {
  const qtd = Math.round(num(ctx.body.quantidade, { min: 1, max: 200, padrao: 0 }));
  if (!(qtd > 0)) erro(400, 'Informe quantas mesas o salão tem.');
  const lojaId = ctx.sessao.loja_id;
  const existentes = new Set((await todos(ctx.db, 'SELECT lower(nome) AS n FROM mesas WHERE loja_id = ? AND ativo = 1', lojaId)).map((m) => m.n));
  const cmds = [];
  for (let i = 1; i <= qtd; i++) {
    const nome = `Mesa ${i}`;
    if (!existentes.has(nome.toLowerCase())) {
      cmds.push(ctx.db.prepare('INSERT INTO mesas (loja_id, nome, ordem) VALUES (?,?,?)').bind(lojaId, nome, i));
    }
  }
  cmds.push(ctx.db.prepare('UPDATE lojas SET usa_mesas = 1 WHERE id = ?').bind(lojaId));
  await ctx.db.batch(cmds);
  return { criadas: cmds.length - 1 };
});

rota('POST', 'mesas', GESTAO, async (ctx) => {
  const nome = txt(ctx.body.nome, 30);
  if (!nome) erro(400, 'Informe o nome da mesa.');
  const m = await um(ctx.db, 'SELECT COALESCE(MAX(ordem),0)+1 AS o FROM mesas WHERE loja_id = ?', ctx.sessao.loja_id);
  const r = await exec(ctx.db, 'INSERT INTO mesas (loja_id, nome, ordem) VALUES (?,?,?)', ctx.sessao.loja_id, nome, m.o);
  return { id: r.meta.last_row_id };
});

rota('PUT', 'mesas/:id', GESTAO, async (ctx) => {
  const nome = txt(ctx.body.nome, 30);
  if (!nome) erro(400, 'Informe o nome da mesa.');
  await exec(ctx.db, 'UPDATE mesas SET nome = ? WHERE id = ? AND loja_id = ?', nome, Number(ctx.params.id), ctx.sessao.loja_id);
  return { ok: true };
});

rota('DELETE', 'mesas/:id', GESTAO, async (ctx) => {
  const id = Number(ctx.params.id);
  const aberta = await um(ctx.db, "SELECT 1 AS x FROM vendas WHERE mesa_id = ? AND status = 'aberta' AND loja_id = ?", id, ctx.sessao.loja_id);
  if (aberta) erro(409, 'Essa mesa tem uma comanda aberta.');
  await exec(ctx.db, 'UPDATE mesas SET ativo = 0 WHERE id = ? AND loja_id = ?', id, ctx.sessao.loja_id);
  return { ok: true };
});

async function comandaAberta(ctx, id) {
  const v = await um(ctx.db, "SELECT * FROM vendas WHERE id = ? AND loja_id = ? AND origem = 'mesa'", Number(id), ctx.sessao.loja_id);
  if (!v) erro(404, 'Comanda não encontrada.');
  if (v.status !== 'aberta') erro(409, 'Essa comanda já foi fechada.');
  return v;
}

rota('POST', 'comandas', TODOS, async (ctx) => {
  const lojaId = ctx.sessao.loja_id;
  const b = ctx.body;
  let mesa = null;
  if (b.mesa_id) {
    mesa = await um(ctx.db, 'SELECT * FROM mesas WHERE id = ? AND loja_id = ? AND ativo = 1', Number(b.mesa_id), lojaId);
    if (!mesa) erro(404, 'Mesa não encontrada.');
    const jaAberta = await um(ctx.db, "SELECT id FROM vendas WHERE mesa_id = ? AND status = 'aberta' AND loja_id = ?", mesa.id, lojaId);
    if (jaAberta) return { id: jaAberta.id, existente: true };
  }
  const nome = mesa ? mesa.nome : txt(b.nome, 40);
  if (!nome) erro(400, 'Informe o nome ou número da comanda.');
  const uuid = `cmd-${tokenAleatorio().slice(0, 24)}`;
  const r = await exec(ctx.db,
    `INSERT INTO vendas (loja_id, uuid, origem, status, mesa_id, comanda, pessoas, usuario_id, estoque_baixado, criado_em)
     VALUES (?,?,'mesa','aberta',?,?,?,?,1,?)`,
    lojaId, uuid, mesa?.id || null, nome, Math.round(num(b.pessoas, { min: 1, max: 99, padrao: 0 })) || null, ctx.sessao.usuario.id, agora());
  return { id: r.meta.last_row_id };
});

rota('GET', 'comandas/:id', TODOS, async (ctx) => {
  const v = await um(ctx.db,
    `SELECT v.*, m.nome AS mesa, u.nome AS aberta_por FROM vendas v LEFT JOIN mesas m ON m.id = v.mesa_id
     LEFT JOIN usuarios u ON u.id = v.usuario_id WHERE v.id = ? AND v.loja_id = ? AND v.origem = 'mesa'`,
    Number(ctx.params.id), ctx.sessao.loja_id);
  if (!v) erro(404, 'Comanda não encontrada.');
  const itens = await todos(ctx.db,
    `SELECT i.*, u.nome AS garcom FROM venda_itens i LEFT JOIN usuarios u ON u.id = i.usuario_id WHERE i.venda_id = ? ORDER BY i.id`, v.id);
  return { comanda: v, itens: itens.map((i) => ({ ...i, adicionais: jsonSeguro(i.adicionais, []) })) };
});

rota('POST', 'comandas/:id/itens', TODOS, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  const { linhas } = await calcularItens(ctx.db, v.loja_id, ctx.body.itens);
  const t = agora();
  const u = ctx.sessao.usuario.id;
  await ctx.db.batch([
    ...comandosItens(ctx.db, v.loja_id, v.uuid, linhas, t, u),
    ...comandosEstoque(ctx.db, v.loja_id, linhas, -1, 'venda', `Comanda ${v.comanda} (#${v.id})`, u, t),
    comandoRecalcular(ctx.db, v.id),
  ]);
  const impressos = await enfileirarProducao(ctx.db, await lojaDaSessao(ctx), v.id, linhas, ctx.sessao.usuario.nome.split(' ')[0]).catch(() => 0);
  return { ok: true, enviados: linhas.length, cozinha: linhas.filter((l) => l.setor).length, impressos };
});

rota('POST', 'comandas/:id/itens/:item/cancelar', TODOS, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  const it = await um(ctx.db, 'SELECT * FROM venda_itens WHERE id = ? AND venda_id = ? AND cancelado = 0', Number(ctx.params.item), v.id);
  if (!it) erro(404, 'Item não encontrado.');
  const papel = ctx.sessao.usuario.papel;
  // o garçom só cancela o que ele mesmo lançou e que a cozinha ainda não começou
  if (papel === 'garcom' && !(it.usuario_id === ctx.sessao.usuario.id && (!it.status_preparo || it.status_preparo === 'pendente'))) {
    erro(403, 'Peça ao caixa ou ao gerente para cancelar esse item.');
  }
  const t = agora();
  const motivo = txt(ctx.body.motivo, 120);
  await ctx.db.batch([
    ctx.db.prepare(`UPDATE venda_itens SET cancelado = 1, status_preparo = NULL,
                    observacao = TRIM(COALESCE(observacao,'') || ' ' || ?) WHERE id = ?`).bind(motivo ? `[Cancelado: ${motivo}]` : '[Cancelado]', it.id),
    ...comandosEstoque(ctx.db, v.loja_id, [it], +1, 'cancelamento', `Item cancelado na comanda #${v.id}`, ctx.sessao.usuario.id, t),
    comandoRecalcular(ctx.db, v.id),
  ]);
  return { ok: true };
});

rota('POST', 'comandas/:id/entregar', TODOS, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  await exec(ctx.db, "UPDATE venda_itens SET status_preparo = 'entregue' WHERE venda_id = ? AND status_preparo = 'pronto'", v.id);
  return { ok: true };
});

rota('POST', 'comandas/:id/transferir', TODOS, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  const mesa = await um(ctx.db, 'SELECT * FROM mesas WHERE id = ? AND loja_id = ? AND ativo = 1', Number(ctx.body.mesa_id), v.loja_id);
  if (!mesa) erro(404, 'Mesa de destino não encontrada.');
  const ocupada = await um(ctx.db, "SELECT id FROM vendas WHERE mesa_id = ? AND status = 'aberta' AND loja_id = ?", mesa.id, v.loja_id);
  if (ocupada) erro(409, `A ${mesa.nome} já está ocupada.`);
  await exec(ctx.db, 'UPDATE vendas SET mesa_id = ?, comanda = ? WHERE id = ?', mesa.id, mesa.nome, v.id);
  return { ok: true };
});

rota('POST', 'comandas/:id/fechar', FECHA_CONTA, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  const loja = await lojaDaSessao(ctx);
  const caixa = await caixaAberto(ctx.db, v.loja_id);
  if (!caixa) erro(409, 'Abra o caixa antes de receber.', { caixa_fechado: true });
  const soma = await um(ctx.db,
    'SELECT COALESCE(SUM(total),0) AS subtotal, COALESCE(SUM(quantidade*custo_unit),0) AS custo FROM venda_itens WHERE venda_id = ? AND cancelado = 0', v.id);
  const subtotal = r2(soma.subtotal);
  if (!(subtotal > 0)) erro(400, 'A comanda está sem itens. Se não vai usar, cancele a comanda.');
  const b = ctx.body;
  const taxa = b.cobrar_servico ? r2(subtotal * (loja.taxa_servico_pct || 0) / 100) : 0;
  const desconto = r2(num(b.desconto, { min: 0, max: subtotal, padrao: 0 }));
  const total = r2(subtotal - desconto + taxa);
  const { pags, troco, recebido } = normalizarPagamentos(b.pagamentos, total);
  const t = agora();
  const u = ctx.sessao.usuario.id;
  await ctx.db.batch([
    ctx.db.prepare(
      `UPDATE vendas SET status = 'concluida', subtotal = ?, custo_total = ?, desconto = ?, taxa_servico = ?, total = ?, caixa_id = ?,
       forma_pagamento = ?, valor_pago = ?, troco = ?, cliente_nome = COALESCE(?, cliente_nome), concluido_em = ? WHERE id = ?`
    ).bind(subtotal, r2(soma.custo), desconto, taxa, total, caixa.id, pags.length === 1 ? pags[0].forma : 'misto', recebido, troco,
      txt(b.cliente_nome, 80) || null, t, v.id),
    ...pags.map((p) => comandoPagamento(ctx.db, v.loja_id, v.uuid, p, caixa.id, u, t)),
  ]);
  return { ok: true, total, troco, taxa_servico: taxa };
});

rota('POST', 'comandas/:id/cancelar', GESTAO, async (ctx) => {
  const v = await comandaAberta(ctx, ctx.params.id);
  await cancelarVenda(ctx, v, txt(ctx.body.motivo, 120));
  return { ok: true };
});

// ---------------------------------------------------------------- tela da cozinha (KDS)

rota('GET', 'cozinha', TODOS, async (ctx) => {
  const setor = SETOR_VALIDO.test(ctx.url.searchParams.get('setor') || '') ? ctx.url.searchParams.get('setor') : null;
  const desde = new Date(Date.now() - 18 * 3600000).toISOString();
  const itens = await todos(ctx.db,
    `SELECT i.id, i.venda_id, i.nome, i.quantidade, i.unidade, i.adicionais, i.observacao, i.setor, i.status_preparo, i.enviado_em,
       v.origem, v.comanda, v.cliente_nome, v.entrega, v.status AS venda_status, m.nome AS mesa, u.nome AS garcom
     FROM venda_itens i JOIN vendas v ON v.id = i.venda_id
     LEFT JOIN mesas m ON m.id = v.mesa_id LEFT JOIN usuarios u ON u.id = i.usuario_id
     WHERE i.loja_id = ? AND i.cancelado = 0 AND i.status_preparo IN ('pendente','preparando')
       AND v.status <> 'cancelada' AND NOT (v.origem = 'online' AND v.status = 'novo')
       AND i.enviado_em >= ? ${setor ? 'AND i.setor = ?' : ''}
     ORDER BY i.enviado_em, i.id LIMIT 300`,
    ctx.sessao.loja_id, desde, ...(setor ? [setor] : []));
  return { itens: itens.map((i) => ({ ...i, adicionais: jsonSeguro(i.adicionais, []) })), agora: agora() };
});

rota('POST', 'cozinha/itens/:id', TODOS, async (ctx) => {
  const st = ctx.body.status;
  if (!['pendente', 'preparando', 'pronto'].includes(st)) erro(400, 'Status inválido.');
  await exec(ctx.db,
    "UPDATE venda_itens SET status_preparo = ?, pronto_em = CASE WHEN ? = 'pronto' THEN ? ELSE NULL END WHERE id = ? AND loja_id = ? AND cancelado = 0 AND setor IS NOT NULL",
    st, st, agora(), Number(ctx.params.id), ctx.sessao.loja_id);
  return { ok: true };
});

rota('POST', 'cozinha/vendas/:id/pronto', TODOS, async (ctx) => {
  const setor = SETOR_VALIDO.test(ctx.body.setor || '') ? ctx.body.setor : null;
  await exec(ctx.db,
    `UPDATE venda_itens SET status_preparo = 'pronto', pronto_em = ? WHERE venda_id = ? AND loja_id = ? AND cancelado = 0
     AND status_preparo IN ('pendente','preparando') ${setor ? 'AND setor = ?' : ''}`,
    agora(), Number(ctx.params.id), ctx.sessao.loja_id, ...(setor ? [setor] : []));
  return { ok: true };
});

// ---------------------------------------------------------------- impressoras e fila de impressão

function validarImpressora(b, setores) {
  const nome = txt(b.nome, 40);
  if (!nome) erro(400, 'Dê um nome para a impressora (ex.: Cozinha, Caixa).');
  const setor = b.setor === SETOR_CAIXA || setores.some((s) => s.id === b.setor) ? b.setor : null;
  if (!setor) erro(400, 'Escolha o setor da impressora.');
  const endereco = txt(b.endereco, 120).trim();
  if (!endereco) erro(400, 'Informe o IP da impressora (ex.: 192.168.0.50) ou o caminho dela no computador.');
  if (/[;&|`$<>]/.test(endereco)) erro(400, 'Endereço da impressora inválido.');
  return {
    nome, setor, endereco,
    porta: Math.round(num(b.porta, { min: 1, max: 65535, padrao: 9100 })),
    colunas: [32, 42, 48, 56, 64].includes(Number(b.colunas)) ? Number(b.colunas) : 48,
    acentos: b.acentos === false || b.acentos === 0 ? 0 : 1,
    vias: Math.round(num(b.vias, { min: 1, max: 3, padrao: 1 })),
  };
}

rota('GET', 'impressoras', GESTAO, async (ctx) => {
  const lojaId = ctx.sessao.loja_id;
  const [imps, fila, pontes] = await ctx.db.batch([
    ctx.db.prepare('SELECT * FROM impressoras WHERE loja_id = ? AND ativo = 1 ORDER BY setor, nome').bind(lojaId),
    ctx.db.prepare(`SELECT f.id, f.tipo, f.status, f.erro, f.tentativas, f.criado_em, f.impresso_em, f.venda_id, i.nome AS impressora
                    FROM impressao_fila f JOIN impressoras i ON i.id = f.impressora_id WHERE f.loja_id = ? ORDER BY f.id DESC LIMIT 15`).bind(lojaId),
    ctx.db.prepare('SELECT id, nome, criado_em, ultimo_contato FROM pontes WHERE loja_id = ? AND ativo = 1 ORDER BY id').bind(lojaId),
  ]);
  return { impressoras: imps.results, fila: fila.results, pontes: pontes.results, instalacao: ctx.env.VENDAI_MODO === 'local' ? 'local' : 'nuvem' };
});

rota('POST', 'impressoras', GESTAO, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const i = validarImpressora(ctx.body, setoresDaLoja(loja));
  const r = await exec(ctx.db,
    'INSERT INTO impressoras (loja_id, nome, setor, endereco, porta, colunas, acentos, vias, criado_em) VALUES (?,?,?,?,?,?,?,?,?)',
    loja.id, i.nome, i.setor, i.endereco, i.porta, i.colunas, i.acentos, i.vias, agora());
  return { id: r.meta.last_row_id };
});

rota('PUT', 'impressoras/:id', GESTAO, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const i = validarImpressora(ctx.body, setoresDaLoja(loja));
  await exec(ctx.db, 'UPDATE impressoras SET nome=?, setor=?, endereco=?, porta=?, colunas=?, acentos=?, vias=? WHERE id = ? AND loja_id = ?',
    i.nome, i.setor, i.endereco, i.porta, i.colunas, i.acentos, i.vias, Number(ctx.params.id), loja.id);
  return { ok: true };
});

rota('DELETE', 'impressoras/:id', GESTAO, async (ctx) => {
  await exec(ctx.db, 'UPDATE impressoras SET ativo = 0 WHERE id = ? AND loja_id = ?', Number(ctx.params.id), ctx.sessao.loja_id);
  return { ok: true };
});

rota('POST', 'impressoras/:id/teste', GESTAO, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const imp = await um(ctx.db, 'SELECT * FROM impressoras WHERE id = ? AND loja_id = ? AND ativo = 1', Number(ctx.params.id), loja.id);
  if (!imp) erro(404, 'Impressora não encontrada.');
  await comandoEnfileirar(ctx.db, loja.id, imp.id, 'teste', null, blocosTeste(loja, imp)).run();
  return { ok: true };
});

rota('POST', 'impressao/fila/:id/reimprimir', TODOS, async (ctx) => {
  const r = await exec(ctx.db,
    "UPDATE impressao_fila SET status = 'pendente', tentativas = 0, erro = NULL, criado_em = ? WHERE id = ? AND loja_id = ?",
    agora(), Number(ctx.params.id), ctx.sessao.loja_id);
  if (!r.meta?.changes) erro(404, 'Impressão não encontrada.');
  return { ok: true };
});

// pré-conta da comanda ou cupom da venda na impressora do caixa
rota('POST', 'impressao/venda/:id', TODOS, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const v = await um(ctx.db, 'SELECT * FROM vendas WHERE id = ? AND loja_id = ?', Number(ctx.params.id), loja.id);
  if (!v) erro(404, 'Venda não encontrada.');
  const tipo = ctx.body.tipo === 'cupom' ? 'cupom' : 'conta';
  if (tipo === 'cupom' && ctx.sessao.usuario.papel === 'garcom') erro(403, 'Peça ao caixa para imprimir o cupom.');
  const imps = await impressorasDoSetor(ctx.db, loja.id, SETOR_CAIXA);
  if (!imps.length) return { ok: false, sem_impressora: true };
  const [itens, pags] = await Promise.all([
    todos(ctx.db, 'SELECT * FROM venda_itens WHERE venda_id = ? ORDER BY id', v.id),
    todos(ctx.db, 'SELECT forma, valor, recebido FROM venda_pagamentos WHERE venda_id = ? ORDER BY id', v.id),
  ]);
  const blocos = blocosConta(loja, v, itens, { tipo, pagamentos: tipo === 'cupom' ? pags : [], taxaPct: loja.taxa_servico_pct });
  await ctx.db.batch(imps.map((i) => comandoEnfileirar(ctx.db, loja.id, i.id, tipo, v.id, blocos)));
  return { ok: true, enfileirados: imps.length };
});

// pontes de impressão (sistema na nuvem imprimindo nas térmicas da loja)
rota('POST', 'pontes', DONO, async (ctx) => {
  const nome = txt(ctx.body.nome, 40) || 'Computador do caixa';
  const token = tokenAleatorio();
  await exec(ctx.db, 'INSERT INTO pontes (loja_id, nome, token_hash, criado_em) VALUES (?,?,?,?)', ctx.sessao.loja_id, nome, await sha256(token), agora());
  // o token aparece só agora; o banco guarda apenas o hash
  return { token };
});

rota('DELETE', 'pontes/:id', DONO, async (ctx) => {
  await exec(ctx.db, 'UPDATE pontes SET ativo = 0 WHERE id = ? AND loja_id = ?', Number(ctx.params.id), ctx.sessao.loja_id);
  return { ok: true };
});

rota('GET', 'ponte/fila', { ponte: true }, async (ctx) => ({ trabalhos: await reivindicar(ctx.db, ctx.ponte.loja_id, 10) }));

rota('POST', 'ponte/fila/:id', { ponte: true }, async (ctx) => {
  const ok = await concluir(ctx.db, Number(ctx.params.id), !!ctx.body.ok, ctx.body.erro, ctx.ponte.loja_id);
  if (!ok) erro(404, 'Trabalho não encontrado.');
  return { ok: true };
});

// ---------------------------------------------------------------- caixa

async function resumoCaixa(db, caixa) {
  const [formas, movs, cont] = await db.batch([
    db.prepare(`SELECT p.forma, COUNT(DISTINCT p.venda_id) AS vendas, SUM(p.valor) AS total
                FROM venda_pagamentos p JOIN vendas v ON v.id = p.venda_id
                WHERE p.caixa_id = ? AND v.status = 'concluida' GROUP BY p.forma`).bind(caixa.id),
    db.prepare(`SELECT tipo, SUM(valor) AS total FROM caixa_movimentos WHERE caixa_id = ? GROUP BY tipo`).bind(caixa.id),
    db.prepare(`SELECT COUNT(DISTINCT p.venda_id) AS n FROM venda_pagamentos p JOIN vendas v ON v.id = p.venda_id
                WHERE p.caixa_id = ? AND v.status = 'concluida'`).bind(caixa.id),
  ]);
  const porForma = Object.fromEntries(formas.results.map((f) => [f.forma, { vendas: f.vendas, total: r2(f.total) }]));
  const mov = Object.fromEntries(movs.results.map((m) => [m.tipo, r2(m.total)]));
  const totalVendas = r2(formas.results.reduce((s, f) => s + f.total, 0));
  const qtd = cont.results[0]?.n || 0;
  const dinheiro = porForma.dinheiro?.total || 0;
  return {
    por_forma: porForma, total_vendas: totalVendas, vendas: qtd, sangrias: mov.sangria || 0, suprimentos: mov.suprimento || 0,
    esperado_dinheiro: r2(caixa.valor_inicial + dinheiro + (mov.suprimento || 0) - (mov.sangria || 0)),
  };
}

rota('GET', 'caixa', TODOS, async (ctx) => {
  const caixa = await caixaAberto(ctx.db, ctx.sessao.loja_id);
  const anteriores = await todos(ctx.db,
    `SELECT c.*, u.nome AS aberto_por, f.nome AS fechado_por_nome FROM caixas c
     LEFT JOIN usuarios u ON u.id = c.usuario_id LEFT JOIN usuarios f ON f.id = c.fechado_por
     WHERE c.loja_id = ? AND c.fechado_em IS NOT NULL ORDER BY c.id DESC LIMIT 10`, ctx.sessao.loja_id);
  if (!caixa) return { caixa: null, anteriores };
  const quem = await um(ctx.db, 'SELECT nome FROM usuarios WHERE id = ?', caixa.usuario_id);
  const movimentos = await todos(ctx.db,
    `SELECT m.*, u.nome AS usuario FROM caixa_movimentos m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.caixa_id = ? ORDER BY m.id`, caixa.id);
  return { caixa: { ...caixa, aberto_por: quem?.nome }, resumo: await resumoCaixa(ctx.db, caixa), movimentos, anteriores };
});

rota('POST', 'caixa/abrir', FECHA_CONTA, async (ctx) => {
  if (await caixaAberto(ctx.db, ctx.sessao.loja_id)) erro(409, 'Já existe um caixa aberto.');
  const valor = r2(num(ctx.body.valor_inicial, { min: 0, max: 1e6, padrao: 0 }));
  await exec(ctx.db, 'INSERT INTO caixas (loja_id, usuario_id, aberto_em, valor_inicial) VALUES (?,?,?,?)',
    ctx.sessao.loja_id, ctx.sessao.usuario.id, agora(), valor);
  return { ok: true };
});

rota('POST', 'caixa/movimento', FECHA_CONTA, async (ctx) => {
  const caixa = await caixaAberto(ctx.db, ctx.sessao.loja_id);
  if (!caixa) erro(409, 'Não há caixa aberto.');
  const tipo = ['sangria', 'suprimento'].includes(ctx.body.tipo) ? ctx.body.tipo : erro(400, 'Tipo inválido.');
  const valor = r2(num(ctx.body.valor, { min: 0.01, max: 1e6, padrao: 0 }));
  if (!(valor > 0)) erro(400, 'Informe o valor.');
  await exec(ctx.db, 'INSERT INTO caixa_movimentos (caixa_id, loja_id, tipo, valor, motivo, usuario_id, criado_em) VALUES (?,?,?,?,?,?,?)',
    caixa.id, ctx.sessao.loja_id, tipo, valor, txt(ctx.body.motivo, 120) || null, ctx.sessao.usuario.id, agora());
  return { ok: true };
});

rota('POST', 'caixa/fechar', FECHA_CONTA, async (ctx) => {
  const caixa = await caixaAberto(ctx.db, ctx.sessao.loja_id);
  if (!caixa) erro(409, 'Não há caixa aberto.');
  const resumo = await resumoCaixa(ctx.db, caixa);
  const informado = r2(num(ctx.body.valor_informado, { min: 0, max: 1e7, padrao: null }) ?? resumo.esperado_dinheiro);
  await exec(ctx.db,
    'UPDATE caixas SET fechado_em = ?, fechado_por = ?, valor_esperado = ?, valor_informado = ?, observacao = ? WHERE id = ?',
    agora(), ctx.sessao.usuario.id, resumo.esperado_dinheiro, informado, txt(ctx.body.observacao, 200) || null, caixa.id);
  return { ok: true, resumo, valor_informado: informado, diferenca: r2(informado - resumo.esperado_dinheiro) };
});

// ---------------------------------------------------------------- relatórios e IA

rota('GET', 'relatorios', GESTAO, async (ctx) => {
  const loja = await lojaDaSessao(ctx);
  const sp = ctx.url.searchParams;
  const p = periodo(sp.get('periodo') || 'hoje', loja.fuso_minutos, sp.get('de'), sp.get('ate'));
  const [rel, baixo] = await Promise.all([
    relatorioVendas(ctx.db, loja.id, p.ini, p.fim, loja.fuso_minutos, { limiteTop: 15 }),
    estoqueBaixo(ctx.db, loja.id),
  ]);
  return { periodo: p, ...rel, estoque_baixo: baixo };
});

rota('GET', 'ia', GESTAO, async (ctx) => usoHoje(ctx.db, await lojaDaSessao(ctx), ctx.env));

rota('POST', 'ia', GESTAO, async (ctx) => {
  const pergunta = txt(ctx.body.pergunta, 1000);
  if (pergunta.length < 3) erro(400, 'Escreva sua pergunta.');
  const loja = await lojaDaSessao(ctx);
  return perguntarIA(ctx.db, loja, ctx.env, pergunta, Array.isArray(ctx.body.historico) ? ctx.body.historico : []);
});

// ---------------------------------------------------------------- loja pública (cardápio / catálogo online)

async function lojaPorSlug(db, slug) {
  const l = await um(db, 'SELECT * FROM lojas WHERE slug = ?', slugify(slug));
  if (!l) erro(404, 'Loja não encontrada.');
  return l;
}

rota('GET', 'publico/:slug', PUBLICO, async (ctx) => {
  const l = await lojaPorSlug(ctx.db, ctx.params.slug);
  const [cats, prods] = await ctx.db.batch([
    ctx.db.prepare('SELECT id, nome, icone FROM categorias WHERE loja_id = ? AND ativo = 1 ORDER BY ordem, nome').bind(l.id),
    ctx.db.prepare(`SELECT id, categoria_id, nome, descricao, unidade, preco, foto, adicionais, controla_estoque, estoque
                    FROM produtos WHERE loja_id = ? AND ativo = 1 AND online = 1 ORDER BY nome`).bind(l.id),
  ]);
  const loja = lojaPublica(l);
  delete loja.id;
  return {
    loja,
    categorias: cats.results,
    produtos: prods.results.map((p) => ({
      id: p.id, categoria_id: p.categoria_id, nome: p.nome, descricao: p.descricao, unidade: p.unidade, preco: p.preco,
      foto: p.foto, adicionais: jsonSeguro(p.adicionais, []),
      disponivel: !p.controla_estoque || p.estoque > 0,
      maximo: p.controla_estoque ? Math.max(0, p.estoque) : null,
    })),
  };
});

rota('POST', 'publico/:slug/pedido', PUBLICO, async (ctx) => {
  const l = await lojaPorSlug(ctx.db, ctx.params.slug);
  if (!l.aceita_pedidos) erro(409, 'A loja não está recebendo pedidos pela internet agora.');
  const chave = `pedido:${ctx.ip}`;
  await verificarBloqueio(ctx.db, chave);
  const b = ctx.body;
  const nome = txt(b.cliente_nome, 80);
  const telefone = soDigitos(b.cliente_telefone).slice(0, 13);
  if (nome.length < 2) erro(400, 'Informe seu nome.');
  if (telefone.length < 10) erro(400, 'Informe um telefone com DDD.');
  const entrega = !!b.entrega;
  if (entrega && !l.faz_entrega) erro(400, 'Esta loja não faz entrega.');
  if (!entrega && !l.faz_retirada) erro(400, 'Esta loja não tem retirada no local.');
  const endereco = txt(b.endereco, 250);
  if (entrega && endereco.length < 5) erro(400, 'Informe o endereço de entrega.');
  const { linhas, subtotal, custo } = await calcularItens(ctx.db, l.id, b.itens, { publico: true });
  if (subtotal < l.pedido_minimo) erro(400, `O pedido mínimo é de R$ ${l.pedido_minimo.toFixed(2).replace('.', ',')}.`);
  const taxa = entrega ? l.taxa_entrega : 0;
  const total = r2(subtotal + taxa);
  const forma = FORMAS_PAGAMENTO.includes(b.forma_pagamento) ? b.forma_pagamento : 'outro';
  let troco = null;
  let valorPago = null;
  if (forma === 'dinheiro' && b.troco_para) {
    valorPago = r2(num(b.troco_para, { min: 0, max: 1e6, padrao: 0 }));
    if (valorPago && valorPago >= total) troco = r2(valorPago - total);
    else valorPago = null;
  }
  await registrarTentativa(ctx.db, chave, { limite: 15, janelaMin: 30, bloqueioMin: 30 });
  const uuid = `web-${tokenAleatorio().slice(0, 24)}`;
  const t = agora();
  await ctx.db.batch([
    ctx.db.prepare(
      `INSERT INTO vendas (loja_id, uuid, origem, status, cliente_nome, cliente_telefone, entrega, endereco, subtotal, taxa_entrega,
       total, custo_total, forma_pagamento, valor_pago, troco, observacao, criado_em)
       VALUES (?,?,'online','novo',?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(l.id, uuid, nome, telefone, entrega ? 1 : 0, entrega ? endereco : null, subtotal, taxa, total, custo, forma,
      valorPago, troco, txt(b.observacao, 300) || null, t),
    ...comandosItens(ctx.db, l.id, uuid, linhas, t),
  ]);
  const v = await um(ctx.db, 'SELECT id FROM vendas WHERE uuid = ?', uuid);
  return {
    numero: v.id, total, subtotal, taxa_entrega: taxa, troco,
    itens: linhas.map((x) => ({ nome: x.nome, quantidade: x.quantidade, unidade: x.unidade, total: x.total, adicionais: jsonSeguro(x.adicionais, []) })),
  };
});
