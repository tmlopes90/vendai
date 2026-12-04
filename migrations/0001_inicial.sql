-- Vendaí — estrutura inicial do banco (SQLite / Cloudflare D1)
-- Todas as datas são gravadas em UTC no formato ISO 8601.

CREATE TABLE IF NOT EXISTS lojas (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  slug            TEXT NOT NULL UNIQUE,
  nome            TEXT NOT NULL,
  segmento        TEXT NOT NULL,
  whatsapp        TEXT,
  endereco        TEXT,
  cidade          TEXT,
  logo            TEXT,
  cor             TEXT DEFAULT '#ff6b1a',
  aceita_pedidos  INTEGER NOT NULL DEFAULT 1,
  faz_entrega     INTEGER NOT NULL DEFAULT 1,
  faz_retirada    INTEGER NOT NULL DEFAULT 1,
  taxa_entrega    REAL NOT NULL DEFAULT 0,
  pedido_minimo   REAL NOT NULL DEFAULT 0,
  horario         TEXT,
  fuso_minutos    INTEGER NOT NULL DEFAULT -240,
  criado_em       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usuarios (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id     INTEGER NOT NULL REFERENCES lojas(id),
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  senha_hash  TEXT NOT NULL,
  senha_salt  TEXT NOT NULL,
  pin_hash    TEXT,
  pin_salt    TEXT,
  papel       TEXT NOT NULL DEFAULT 'caixa',   -- dono | gerente | caixa
  ativo       INTEGER NOT NULL DEFAULT 1,
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usuarios_loja ON usuarios(loja_id);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id),
  loja_id     INTEGER NOT NULL REFERENCES lojas(id),
  criada_em   TEXT NOT NULL,
  expira_em   TEXT NOT NULL,
  ultimo_uso  TEXT NOT NULL,
  bloqueada   INTEGER NOT NULL DEFAULT 0,
  falhas_pin  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sessoes_usuario ON sessoes(usuario_id);

CREATE TABLE IF NOT EXISTS tentativas (
  chave          TEXT PRIMARY KEY,
  falhas         INTEGER NOT NULL DEFAULT 0,
  janela_inicio  TEXT NOT NULL,
  bloqueado_ate  TEXT
);

CREATE TABLE IF NOT EXISTS categorias (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id  INTEGER NOT NULL REFERENCES lojas(id),
  nome     TEXT NOT NULL,
  icone    TEXT,
  ordem    INTEGER NOT NULL DEFAULT 0,
  ativo    INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_categorias_loja ON categorias(loja_id, ativo, ordem);

CREATE TABLE IF NOT EXISTS produtos (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id           INTEGER NOT NULL REFERENCES lojas(id),
  categoria_id      INTEGER REFERENCES categorias(id),
  nome              TEXT NOT NULL,
  descricao         TEXT,
  unidade           TEXT NOT NULL DEFAULT 'un',
  preco             REAL NOT NULL DEFAULT 0,
  custo             REAL NOT NULL DEFAULT 0,
  controla_estoque  INTEGER NOT NULL DEFAULT 1,
  estoque           REAL NOT NULL DEFAULT 0,
  estoque_minimo    REAL NOT NULL DEFAULT 0,
  codigo_barras     TEXT,
  foto              TEXT,
  adicionais        TEXT,          -- JSON: [{"nome":"Bacon","preco":4}]
  online            INTEGER NOT NULL DEFAULT 1,
  ativo             INTEGER NOT NULL DEFAULT 1,
  criado_em         TEXT NOT NULL,
  atualizado_em     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_produtos_loja ON produtos(loja_id, ativo);
CREATE INDEX IF NOT EXISTS idx_produtos_barras ON produtos(loja_id, codigo_barras);

CREATE TABLE IF NOT EXISTS caixas (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id          INTEGER NOT NULL REFERENCES lojas(id),
  usuario_id       INTEGER NOT NULL REFERENCES usuarios(id),
  aberto_em        TEXT NOT NULL,
  valor_inicial    REAL NOT NULL DEFAULT 0,
  fechado_em       TEXT,
  fechado_por      INTEGER REFERENCES usuarios(id),
  valor_esperado   REAL,
  valor_informado  REAL,
  observacao       TEXT
);
CREATE INDEX IF NOT EXISTS idx_caixas_loja ON caixas(loja_id, fechado_em);

CREATE TABLE IF NOT EXISTS caixa_movimentos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  caixa_id    INTEGER NOT NULL REFERENCES caixas(id),
  loja_id     INTEGER NOT NULL REFERENCES lojas(id),
  tipo        TEXT NOT NULL,          -- sangria | suprimento
  valor       REAL NOT NULL,
  motivo      TEXT,
  usuario_id  INTEGER REFERENCES usuarios(id),
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_caixa_mov ON caixa_movimentos(caixa_id);

CREATE TABLE IF NOT EXISTS vendas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id           INTEGER NOT NULL REFERENCES lojas(id),
  uuid              TEXT NOT NULL UNIQUE,
  origem            TEXT NOT NULL DEFAULT 'balcao',  -- balcao | online
  status            TEXT NOT NULL,                   -- novo | aceito | pronto | concluida | cancelada
  caixa_id          INTEGER REFERENCES caixas(id),
  usuario_id        INTEGER REFERENCES usuarios(id),
  cliente_nome      TEXT,
  cliente_telefone  TEXT,
  entrega           INTEGER NOT NULL DEFAULT 0,
  endereco          TEXT,
  subtotal          REAL NOT NULL DEFAULT 0,
  desconto          REAL NOT NULL DEFAULT 0,
  taxa_entrega      REAL NOT NULL DEFAULT 0,
  total             REAL NOT NULL DEFAULT 0,
  custo_total       REAL NOT NULL DEFAULT 0,
  forma_pagamento   TEXT,             -- dinheiro | pix | debito | credito | outro
  valor_pago        REAL,
  troco             REAL,
  observacao        TEXT,
  estoque_baixado   INTEGER NOT NULL DEFAULT 0,
  offline           INTEGER NOT NULL DEFAULT 0,
  criado_em         TEXT NOT NULL,
  concluido_em      TEXT,
  cancelado_em      TEXT
);
CREATE INDEX IF NOT EXISTS idx_vendas_loja_data ON vendas(loja_id, status, criado_em);
CREATE INDEX IF NOT EXISTS idx_vendas_caixa ON vendas(caixa_id);
CREATE INDEX IF NOT EXISTS idx_vendas_origem ON vendas(loja_id, origem, status);

CREATE TABLE IF NOT EXISTS venda_itens (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  venda_id     INTEGER NOT NULL REFERENCES vendas(id),
  loja_id      INTEGER NOT NULL REFERENCES lojas(id),
  produto_id   INTEGER REFERENCES produtos(id),
  nome         TEXT NOT NULL,
  unidade      TEXT NOT NULL,
  quantidade   REAL NOT NULL,
  preco_unit   REAL NOT NULL,
  custo_unit   REAL NOT NULL DEFAULT 0,
  adicionais   TEXT,
  observacao   TEXT,
  total        REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_itens_venda ON venda_itens(venda_id);
CREATE INDEX IF NOT EXISTS idx_itens_produto ON venda_itens(loja_id, produto_id);

CREATE TABLE IF NOT EXISTS estoque_movimentos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id     INTEGER NOT NULL REFERENCES lojas(id),
  produto_id  INTEGER NOT NULL REFERENCES produtos(id),
  tipo        TEXT NOT NULL,      -- venda | entrada | ajuste | cancelamento
  quantidade  REAL NOT NULL,      -- positivo entra, negativo sai
  saldo       REAL,
  referencia  TEXT,
  usuario_id  INTEGER REFERENCES usuarios(id),
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_estoque_mov ON estoque_movimentos(loja_id, produto_id, criado_em);

CREATE TABLE IF NOT EXISTS ia_uso (
  loja_id    INTEGER NOT NULL,
  dia        TEXT NOT NULL,
  perguntas  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (loja_id, dia)
);
