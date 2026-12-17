// Monta os bytes ESC/POS de um impresso a partir de "blocos" simples.
// Não depende de nada: roda no Cloudflare, no servidor local e na ponte de impressão.
//
// Blocos:
//   { t: 'texto', v: 'Mesa 4', grande: true, negrito: true, centro: true }
//   { t: 'par', e: 'Subtotal', d: 'R$ 10,00', negrito: true }   (esquerda e direita na mesma linha)
//   { t: 'linha' }                                               (tracejado)
//   { t: 'espaco' }

const ESC = 0x1b; const GS = 0x1d;

// página de código 850 (ESC t 2): letras acentuadas do português
const CP850 = {
  'á': 0xa0, 'à': 0x85, 'â': 0x83, 'ã': 0xc6, 'ä': 0x84, 'é': 0x82, 'ê': 0x88, 'è': 0x8a, 'í': 0xa1, 'ì': 0x8d,
  'ó': 0xa2, 'ô': 0x93, 'õ': 0xe4, 'ò': 0x95, 'ö': 0x94, 'ú': 0xa3, 'ù': 0x97, 'ü': 0x81, 'ç': 0x87, 'ñ': 0xa4,
  'Á': 0xb5, 'À': 0xb7, 'Â': 0xb6, 'Ã': 0xc7, 'É': 0x90, 'Ê': 0xd2, 'Í': 0xd6, 'Ó': 0xe0, 'Ô': 0xe2, 'Õ': 0xe5,
  'Ú': 0xe9, 'Ü': 0x9a, 'Ç': 0x80, 'Ñ': 0xa5, 'º': 0xa7, 'ª': 0xa6, '°': 0xf8,
};
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ºª°]/g, 'o');

function codificar(texto, acentos) {
  const s = String(texto ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/…/g, '...');
  const out = [];
  for (const ch of acentos ? s : semAcento(s)) {
    const c = ch.codePointAt(0);
    if (c >= 0x20 && c < 0x7f) out.push(c);
    else if (c === 0x0a) out.push(0x0a);
    else if (acentos && CP850[ch] !== undefined) out.push(CP850[ch]);
    else { const t = semAcento(ch); out.push(t.length === 1 && t.charCodeAt(0) < 0x7f ? t.charCodeAt(0) : 0x3f); }
  }
  return out;
}

// quebra o texto em linhas de no máximo n caracteres
export function quebrar(texto, n) {
  const linhas = [];
  for (const par of String(texto ?? '').split('\n')) {
    let atual = '';
    for (const palavra of par.split(/\s+/).filter(Boolean)) {
      if (!atual) atual = palavra;
      else if ((atual + ' ' + palavra).length <= n) atual += ' ' + palavra;
      else { linhas.push(atual); atual = palavra; }
      while (atual.length > n) { linhas.push(atual.slice(0, n)); atual = atual.slice(n); }
    }
    linhas.push(atual);
  }
  return linhas;
}

export function renderizar(blocos, { colunas = 48, acentos = true, vias = 1 } = {}) {
  const um = [ESC, 0x40, ESC, 0x74, acentos ? 2 : 0];
  for (const b of blocos || []) {
    const grande = !!b.grande;
    const larg = grande ? Math.floor(colunas / 2) : colunas;
    um.push(ESC, 0x61, b.centro ? 1 : 0);
    um.push(ESC, 0x45, b.negrito ? 1 : 0);
    um.push(GS, 0x21, grande ? 0x11 : 0x00);
    if (b.t === 'texto') {
      for (const l of quebrar(b.v, larg)) um.push(...codificar(l, acentos), 0x0a);
    } else if (b.t === 'par') {
      const d = String(b.d ?? '');
      const linhasE = quebrar(b.e, Math.max(8, larg - d.length - 1));
      linhasE.forEach((l, i) => {
        const fim = i === linhasE.length - 1 ? d : '';
        um.push(...codificar(l + ' '.repeat(Math.max(1, larg - l.length - fim.length)) + fim, acentos), 0x0a);
      });
    } else if (b.t === 'linha') {
      um.push(...codificar('-'.repeat(colunas), acentos), 0x0a);
    } else if (b.t === 'espaco') {
      um.push(0x0a);
    }
  }
  um.push(ESC, 0x45, 0, GS, 0x21, 0, ESC, 0x61, 0);
  um.push(0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00); // avança e corta (corte parcial)
  const total = [];
  for (let i = 0; i < Math.max(1, Math.min(5, vias)); i++) total.push(...um);
  return new Uint8Array(total);
}

// versão em texto puro (para pré-visualizar e testar)
export function emTexto(blocos, { colunas = 48 } = {}) {
  const out = [];
  for (const b of blocos || []) {
    const larg = b.grande ? Math.floor(colunas / 2) : colunas;
    const centro = (l) => (b.centro ? ' '.repeat(Math.max(0, Math.floor((larg - l.length) / 2))) + l : l);
    if (b.t === 'texto') quebrar(b.v, larg).forEach((l) => out.push(centro(l)));
    else if (b.t === 'par') {
      const d = String(b.d ?? ''); const ls = quebrar(b.e, Math.max(8, larg - d.length - 1));
      ls.forEach((l, i) => { const f = i === ls.length - 1 ? d : ''; out.push(l + ' '.repeat(Math.max(1, larg - l.length - f.length)) + f); });
    } else if (b.t === 'linha') out.push('-'.repeat(colunas));
    else if (b.t === 'espaco') out.push('');
  }
  return out.join('\n');
}
