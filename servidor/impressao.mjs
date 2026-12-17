// Envio dos impressos para as térmicas (ESC/POS).
//   - impressora de rede: IP e porta (normalmente 9100)
//   - impressora no computador: caminho do compartilhamento (\\localhost\NomeDaImpressora) ou dispositivo (/dev/usb/lp0)
// Usado pelo servidor local (lendo a fila do banco) e pela ponte (lendo a fila da nuvem).

import net from 'node:net';
import { writeFile } from 'node:fs/promises';
import { renderizar } from '../src/escpos.js';
import { reivindicar, concluir } from '../src/impressao.js';

const ehIP = (s) => /^(\d{1,3}\.){3}\d{1,3}$/.test(s) || /^[a-z0-9.-]+\.(local|lan)$/i.test(s);

export function enviarBytes(endereco, porta, bytes, timeoutMs = 6000) {
  if (!ehIP(endereco)) return writeFile(endereco, bytes);
  return new Promise((ok, falha) => {
    const s = net.createConnection({ host: endereco, port: porta || 9100 });
    const t = setTimeout(() => { s.destroy(); falha(new Error(`Sem resposta da impressora ${endereco}`)); }, timeoutMs);
    s.on('connect', () => s.end(Buffer.from(bytes)));
    s.on('close', (erro) => { clearTimeout(t); if (!erro) ok(); });
    s.on('error', (e) => { clearTimeout(t); falha(new Error(`Impressora ${endereco}: ${e.code || e.message}`)); });
  });
}

export async function imprimirTrabalho(j) {
  const bytes = renderizar(j.conteudo, { colunas: j.colunas, acentos: j.acentos, vias: j.vias });
  await enviarBytes(j.endereco, j.porta, bytes);
}

// impressão no servidor local: lê a fila direto do banco
export function iniciarImpressaoLocal(db, { intervaloMs = 1000 } = {}) {
  let ocupado = false;
  setInterval(async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      for (const j of await reivindicar(db, null, 10)) {
        try { await imprimirTrabalho(j); await concluir(db, j.id, true); }
        catch (e) { console.error('[impressão]', e.message); await concluir(db, j.id, false, e.message); }
      }
    } catch (e) { console.error('[impressão] fila:', e.message); }
    finally { ocupado = false; }
  }, intervaloMs);
}
