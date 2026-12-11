# Vendaí

Controle de vendas para qualquer negócio que movimenta mercadoria: lanchonete, mercado, hortifruti,
material de construção, pet shop, loja de roupas e outros. Uma solução **TAK Dev**.

- **Painel do lojista** (`vendai.takdev.com.br`): caixa (PDV), pedidos online, produtos e estoque, abertura e fechamento de caixa, relatórios e assistente de IA.
- **Loja pública** (`vendai.takdev.com.br/nome-da-loja`): cardápio ou catálogo online, com pedido enviado ao painel e ao WhatsApp da loja.

## O que já faz

| Área | Recursos |
|---|---|
| Cadastro | **Só por convite** (link de uso único, válido por 7 dias, gerado na aba Plataforma): dados da loja e de acesso. |
| Primeiro login | O dono escolhe o **ramo de atendimento** (15 opções em 5 grupos), o **modo da tela do caixa** e se quer o catálogo pronto. Dá para trocar em Ajustes. |
| Modos do caixa | **Cardápio** (botões grandes, adicionais, nome do cliente/mesa) · **Balança** (teclado grande para o peso) · **Balcão** (lista compacta, leitor sempre pronto, `3*código` para quantidade). Grade ou lista pode ser trocada no próprio caixa. |
| Tema | Claro (padrão, branco e laranja) ou escuro, com botão no rodapé. A escolha fica salva no aparelho. |
| Plataforma | Aba do administrador TAK Dev (`tmlopes`): gerar e cancelar convites, ver todas as lojas, produtos e vendas. |
| Produtos | Venda por unidade, kg, g, L, m, m², m³, fardo, saco, milheiro… Preço, custo, código de barras, foto, adicionais (ex.: bacon, borda), mostrar ou não na loja online. Importar catálogo de outro segmento. |
| Estoque | Entrada (com custo), perda e contagem. Baixa automática na venda, devolução no cancelamento, histórico por produto, aviso de estoque mínimo. O controle liga sozinho na primeira entrada. |
| Caixa (PDV) | Busca e leitor de código de barras, quantidade fracionada, adicionais, desconto, 5 formas de pagamento, troco, cupom não fiscal para impressão, atalho F2. |
| Sem internet | O app abre e vende offline. As vendas ficam numa fila e sincronizam sozinhas (sem duplicar). |
| Caixa (gaveta) | Abertura com fundo, sangria, suprimento, fechamento com conferência do dinheiro e histórico. |
| Pedidos online | Entrega ou retirada, taxa e pedido mínimo, aviso sonoro de pedido novo, aceitar → pronto → concluir, mensagem pronta no WhatsApp. |
| Relatórios | Faturamento, vendas, ticket médio, lucro bruto, vendas por dia/hora, formas de pagamento, mais vendidos, estoque baixo. |
| Assistente IA | Perguntas em português sobre vendas, estoque e lucro, usando os números da loja (Claude, da Anthropic). Limite diário por loja. |
| Usuários | Dono, gerente e caixa. Login com senha e PIN para desbloquear a tela. |

## Segurança

- Senha com PBKDF2-SHA256 (100 mil iterações) e salt. PIN com hash e limite de 5 tentativas.
- Sessão em cookie `HttpOnly`, `Secure`, `SameSite=Lax`, válida por 12 horas (um turno).
- Após **15 minutos parado** a tela bloqueia e pede o PIN (o servidor também bloqueia a sessão).
- Bloqueio de 15 minutos após 5 senhas erradas. Escritas só são aceitas vindas do próprio site.
- Preços sempre recalculados no servidor. Cada loja só enxerga os próprios dados.

## Estrutura

```
public/                 o que é servido (output directory do Cloudflare Pages)
  index.html, app.js    painel do lojista (PWA, JavaScript puro)
  loja.html, loja.js    loja pública
  estilo.css, loja.css  estilos
  sw.js                 service worker (offline) — aumente a versão CACHE ao mudar arquivos
functions/
  api/[[path]].js       adaptador Cloudflare → núcleo (rotas /api/*)
  [slug].js             /nome-da-loja → página da loja
src/                    núcleo da API, sem dependência do Cloudflare
  app.js                rotas e regras de negócio
  auth.js               senhas, PIN, sessões, tentativas
  relatorios.js, ia.js  relatórios e assistente
  segmentos.js          catálogos-modelo por segmento
  armazenamento.js      fotos no R2 (FOTOS) ou KV (FOTOS_KV)
migrations/             SQL do banco (D1 / SQLite), em ordem
dev/servidor.mjs        servidor local em Node com SQLite (testes e base do servidor próprio)
```

## Rodar localmente

Precisa do Node 22 ou mais novo. Não tem dependências para instalar.

```bash
node dev/servidor.mjs          # http://localhost:8788
DEV_IA_FALSA=1 node dev/servidor.mjs   # simula o assistente sem gastar API
```

Os dados ficam em `dev/.dados/` (banco SQLite e fotos). Para ativar a IA de verdade localmente, crie um arquivo `.dev.vars` (já ignorado pelo git) com `ANTHROPIC_API_KEY=...`.

## Publicação no Cloudflare

| Item | Valor |
|---|---|
| Projeto Pages | `vendai` |
| Build command | (vazio) |
| Build output directory | `public` |
| Domínio | `vendai.takdev.com.br` |
| D1 | banco `vendai-db` → binding **`DB`** |
| Fotos | KV `vendai-fotos` → binding **`FOTOS_KV`** (ou um bucket R2 → binding **`FOTOS`**) |
| Variáveis | `ANTHROPIC_API_KEY` (segredo), `IA_MODELO` (opcional, padrão `claude-haiku-5-5`), `IA_LIMITE` (opcional, padrão 20 perguntas por loja por dia) |

Cada `git push` na `main` publica sozinho. Mudanças no banco: criar um novo arquivo em `migrations/` (ex.: `0002_...sql`) e aplicar no D1 (console do Cloudflare ou conector do Claude).

## Administrador

O usuário `tmlopes` (loja "TAK Dev (demonstração)") é o administrador da plataforma e vê a aba **Plataforma**, onde gera os convites.

## Recuperar o acesso do administrador

Se o administrador (`tmlopes`) esquecer a senha:
1. Cloudflare → projeto `vendai` → **Settings** → **Variables and Secrets** → **Add** → tipo **Secret**, nome `SETUP_TOKEN`, valor = um código qualquer. Depois **Deployments** → **Retry deployment**.
2. Na tela de login aparece **Recuperar acesso do administrador**: informar usuário, o código, a nova senha e o novo PIN.
3. Apagar a variável `SETUP_TOKEN` e fazer **Retry deployment** de novo.

Usuários das lojas: o dono redefine a senha e o PIN em **Ajustes → Usuários**.

## Servidor próprio (futuro)

`dev/servidor.mjs` já roda o mesmo núcleo com SQLite e fotos em disco:

```bash
PORTA=3000 DADOS=/var/lib/vendai node dev/servidor.mjs
```

Coloque atrás de um proxy com HTTPS (Nginx ou Caddy), repassando o cabeçalho `X-Forwarded-Proto`. Para migrar os dados, exporte o D1 em SQL e importe no SQLite.

## Próximos passos sugeridos

- Etiqueta de balança (EAN-13 de peso/preço variável) no leitor do PDV.
- Pagamento dividido em mais de uma forma.
- Clientes com fiado / conta corrente.
- Grade de tamanho e cor (moda e calçados).
- Comanda e mesa por QR code (restaurantes).
- Integração com a maquininha FlexPay.
