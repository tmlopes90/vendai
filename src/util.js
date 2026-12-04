// Funções utilitárias do núcleo. Sem dependência de Cloudflare.

export class ErroHttp extends Error {
  constructor(status, mensagem, extra) {
    super(mensagem);
    this.status = status;
    this.extra = extra;
  }
}

export function erro(status, mensagem, extra) {
  throw new ErroHttp(status, mensagem, extra);
}

export function json(dados, status = 200, cabecalhos = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...cabecalhos,
    },
  });
}

export const agora = () => new Date().toISOString();

export function somarMinutos(iso, minutos) {
  return new Date(new Date(iso).getTime() + minutos * 60000).toISOString();
}

export function txt(valor, max = 200) {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

export function num(valor, { min = -1e12, max = 1e12, padrao = null } = {}) {
  if (valor === null || valor === undefined || valor === '') return padrao;
  const n = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, n));
}

export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const r3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;

export function slugify(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export const SLUGS_RESERVADOS = new Set([
  'api', 'app', 'admin', 'loja', 'login', 'entrar', 'cadastro', 'painel', 'sw', 'icones',
  'img', 'static', 'assets', 'manifest', 'www', 'vendai', 'suporte', 'ajuda', 'termos',
  'privacidade', 'functions', 'favicon',
]);

export function emailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function soDigitos(v) {
  return String(v || '').replace(/\D/g, '');
}

export function jsonSeguro(texto, padrao) {
  if (!texto) return padrao;
  try { return JSON.parse(texto); } catch { return padrao; }
}

// Unidades aceitas. "fracionada" = permite quantidade com casas decimais.
export const UNIDADES = {
  un: { nome: 'Unidade', fracionada: false },
  kg: { nome: 'Quilo', fracionada: true },
  g: { nome: 'Grama', fracionada: true },
  l: { nome: 'Litro', fracionada: true },
  ml: { nome: 'Mililitro', fracionada: true },
  m: { nome: 'Metro', fracionada: true },
  m2: { nome: 'Metro quadrado', fracionada: true },
  m3: { nome: 'Metro cúbico', fracionada: true },
  cx: { nome: 'Caixa', fracionada: false },
  fd: { nome: 'Fardo', fracionada: false },
  sc: { nome: 'Saco', fracionada: false },
  pc: { nome: 'Peça', fracionada: false },
  par: { nome: 'Par', fracionada: false },
  dz: { nome: 'Dúzia', fracionada: false },
  mil: { nome: 'Milheiro', fracionada: true },
  porcao: { nome: 'Porção', fracionada: false },
};

export const FORMAS_PAGAMENTO = ['dinheiro', 'pix', 'debito', 'credito', 'outro'];
