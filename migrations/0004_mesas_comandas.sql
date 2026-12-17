-- VendAI — mesas, comandas, tela da cozinha e pagamentos divididos.

-- Mesas do salão
CREATE TABLE IF NOT EXISTS mesas (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id  INTEGER NOT NULL REFERENCES lojas(id),
  nome     TEXT NOT NULL,
  ordem    INTEGER NOT NULL DEFAULT 0,
  ativo    INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_mesas_loja ON mesas(loja_id, ativo, ordem);

ALTER TABLE lojas ADD COLUMN usa_mesas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lojas ADD COLUMN taxa_servico_pct REAL NOT NULL DEFAULT 10;

-- Comanda = venda com origem 'mesa' e status 'aberta' até o fechamento
ALTER TABLE vendas ADD COLUMN mesa_id INTEGER REFERENCES mesas(id);
ALTER TABLE vendas ADD COLUMN comanda TEXT;
ALTER TABLE vendas ADD COLUMN pessoas INTEGER;
ALTER TABLE vendas ADD COLUMN taxa_servico REAL NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_vendas_mesa ON vendas(loja_id, status, mesa_id);

-- Setor de produção do produto (cozinha, bar) e andamento de cada item
ALTER TABLE produtos ADD COLUMN setor TEXT;
ALTER TABLE venda_itens ADD COLUMN setor TEXT;
ALTER TABLE venda_itens ADD COLUMN status_preparo TEXT;      -- pendente | preparando | pronto
ALTER TABLE venda_itens ADD COLUMN enviado_em TEXT;
ALTER TABLE venda_itens ADD COLUMN pronto_em TEXT;
ALTER TABLE venda_itens ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id);
ALTER TABLE venda_itens ADD COLUMN cancelado INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_itens_preparo ON venda_itens(loja_id, status_preparo);

-- Pagamentos (uma venda pode ser paga em mais de uma forma)
CREATE TABLE IF NOT EXISTS venda_pagamentos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  venda_id    INTEGER NOT NULL REFERENCES vendas(id),
  loja_id     INTEGER NOT NULL REFERENCES lojas(id),
  forma       TEXT NOT NULL,
  valor       REAL NOT NULL,          -- valor que abate da conta
  recebido    REAL,                   -- valor entregue pelo cliente (dinheiro)
  troco       REAL NOT NULL DEFAULT 0,
  caixa_id    INTEGER REFERENCES caixas(id),
  usuario_id  INTEGER REFERENCES usuarios(id),
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pag_venda ON venda_pagamentos(venda_id);
CREATE INDEX IF NOT EXISTS idx_pag_caixa ON venda_pagamentos(caixa_id);

-- Vendas antigas passam a ter o pagamento registrado na tabela nova
INSERT INTO venda_pagamentos (venda_id, loja_id, forma, valor, recebido, troco, caixa_id, usuario_id, criado_em)
  SELECT v.id, v.loja_id, COALESCE(v.forma_pagamento, 'outro'), v.total, v.valor_pago, COALESCE(v.troco, 0), v.caixa_id, v.usuario_id,
         COALESCE(v.concluido_em, v.criado_em)
  FROM vendas v
  WHERE v.status IN ('concluida', 'cancelada') AND v.concluido_em IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM venda_pagamentos p WHERE p.venda_id = v.id);
