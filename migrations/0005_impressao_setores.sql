-- VendAI — setores de produção com nome livre, impressoras térmicas, fila de impressão
-- e pontes de impressão (programa no computador da loja que imprime pedidos da nuvem).

-- Setores da loja em JSON: [{"id":"cozinha","nome":"Cozinha"}, ...]. Nulo = padrão (Cozinha e Bar).
ALTER TABLE lojas ADD COLUMN setores TEXT;

CREATE TABLE IF NOT EXISTS impressoras (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id    INTEGER NOT NULL REFERENCES lojas(id),
  nome       TEXT NOT NULL,
  setor      TEXT NOT NULL,              -- id do setor ou 'caixa' (contas e cupons)
  endereco   TEXT NOT NULL,              -- IP da impressora de rede, ou caminho (\\PC\Impressora, /dev/usb/lp0)
  porta      INTEGER NOT NULL DEFAULT 9100,
  colunas    INTEGER NOT NULL DEFAULT 48, -- 48 = bobina 80 mm, 32 = 58 mm
  acentos    INTEGER NOT NULL DEFAULT 1,  -- 0 = imprime sem acento (impressoras sem página de código)
  vias       INTEGER NOT NULL DEFAULT 1,
  ativo      INTEGER NOT NULL DEFAULT 1,
  criado_em  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_impressoras_loja ON impressoras(loja_id, ativo, setor);

CREATE TABLE IF NOT EXISTS impressao_fila (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id       INTEGER NOT NULL REFERENCES lojas(id),
  impressora_id INTEGER NOT NULL REFERENCES impressoras(id),
  tipo          TEXT NOT NULL,           -- producao | conta | cupom | teste
  venda_id      INTEGER,
  conteudo      TEXT NOT NULL,           -- blocos em JSON (ver src/escpos.js)
  status        TEXT NOT NULL DEFAULT 'pendente',  -- pendente | enviando | impresso | erro
  tentativas    INTEGER NOT NULL DEFAULT 0,
  erro          TEXT,
  criado_em     TEXT NOT NULL,
  tentado_em    TEXT,
  impresso_em   TEXT
);
CREATE INDEX IF NOT EXISTS idx_fila_status ON impressao_fila(status, loja_id, id);

CREATE TABLE IF NOT EXISTS pontes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id         INTEGER NOT NULL REFERENCES lojas(id),
  nome            TEXT NOT NULL,
  token_hash      TEXT NOT NULL UNIQUE,
  criado_em       TEXT NOT NULL,
  ultimo_contato  TEXT,
  ativo           INTEGER NOT NULL DEFAULT 1
);
