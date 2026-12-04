-- Vendaí — convites, login por nome de usuário e administrador da plataforma.

ALTER TABLE usuarios ADD COLUMN login TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_login ON usuarios(login);
ALTER TABLE usuarios ADD COLUMN admin_plataforma INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS convites (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash  TEXT NOT NULL UNIQUE,
  nota        TEXT,
  criado_por  INTEGER REFERENCES usuarios(id),
  criado_em   TEXT NOT NULL,
  expira_em   TEXT NOT NULL,
  usado_em    TEXT,
  loja_id     INTEGER REFERENCES lojas(id),
  cancelado   INTEGER NOT NULL DEFAULT 0
);

-- Administrador da plataforma (TAK Dev). Entra sem senha definida:
-- o primeiro acesso é feito pela tela "Primeiro acesso" com o SETUP_TOKEN do Cloudflare.
INSERT INTO lojas (slug, nome, segmento, cidade, criado_em)
  SELECT 'takdev', 'TAK Dev (demonstração)', 'outro', 'Campo Grande', '2026-12-04T15:30:00Z'
  WHERE NOT EXISTS (SELECT 1 FROM lojas WHERE slug = 'takdev');
INSERT INTO categorias (loja_id, nome, icone, ordem)
  SELECT id, 'Geral', '📦', 0 FROM lojas WHERE slug = 'takdev'
  AND NOT EXISTS (SELECT 1 FROM categorias c JOIN lojas l ON l.id = c.loja_id WHERE l.slug = 'takdev');
INSERT INTO usuarios (loja_id, nome, email, login, senha_hash, senha_salt, papel, admin_plataforma, criado_em)
  SELECT id, 'Thiago', 'tmlopes90@gmail.com', 'tmlopes', '', '', 'dono', 1, '2026-12-04T15:30:00Z' FROM lojas WHERE slug = 'takdev'
  AND NOT EXISTS (SELECT 1 FROM usuarios WHERE login = 'tmlopes');
