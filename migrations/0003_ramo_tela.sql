-- Vendaí — ramo de atendimento escolhido no primeiro login e modo da tela do caixa.
ALTER TABLE lojas ADD COLUMN configurada INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lojas ADD COLUMN modo_tela TEXT NOT NULL DEFAULT 'cardapio';
UPDATE lojas SET configurada = 1 WHERE segmento <> 'outro';
UPDATE lojas SET modo_tela = CASE
  WHEN segmento IN ('hortifruti', 'acougue') THEN 'balanca'
  WHEN segmento IN ('mercearia', 'distribuidora', 'material_construcao', 'pet_shop', 'moda', 'cosmeticos', 'papelaria') THEN 'balcao'
  ELSE 'cardapio' END;
