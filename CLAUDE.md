# Vendaí — instruções para o Claude

- App da TAK Dev publicado em `vendai.takdev.com.br` (Cloudflare Pages `vendai`, output `public/`, D1 `vendai-db` binding `DB`, fotos no KV `vendai-fotos` binding `FOTOS_KV`).
- Toda regra de negócio fica em `src/` (sem dependência do Cloudflare). `functions/` só adapta. Mantenha assim para facilitar o servidor próprio.
- Testar com `node dev/servidor.mjs` (SQLite local, `DEV_IA_FALSA=1` simula a IA) e navegador sem tela (Playwright + /usr/bin/google-chrome).
- Ao mudar arquivos de `public/`, aumentar a versão `CACHE` em `public/sw.js`.
- Mudança de banco: novo arquivo numerado em `migrations/`, aplicado no D1 de produção pelo conector do Cloudflare.
- Textos da interface em português do Brasil. Sem frameworks no front (JavaScript puro).
- Nunca colocar chaves no código; só nomes de variáveis (`ANTHROPIC_API_KEY`).
- Commits assinados como "Thiago <tmlopes90@gmail.com>".
