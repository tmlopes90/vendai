# VendAI — instalação no estabelecimento

O VendAI funciona de dois jeitos. O código é o mesmo; muda só onde ele roda.

| | Na nuvem (padrão) | Local (servidor no estabelecimento) |
|---|---|---|
| Endereço | vendai.takdev.com.br | IP ou endereço da rede interna |
| Sem internet | só o caixa de balcão continua vendendo | tudo funciona (mesas, cozinha, caixa, impressão) |
| Impressoras térmicas | pela **ponte de impressão** | direto do servidor |
| Cardápio/loja online | sim | ainda não (próxima etapa: espelho e nuvem) |
| Manutenção | nenhuma no cliente | computador ligado, nobreak, backups |

Requisito comum: **Node.js 22 LTS ou mais novo** (nodejs.org → versão LTS → instalar com as opções padrão).

---

## 1. Instalação local (servidor no estabelecimento)

### O computador
- De preferência um **mini PC só para isso**, ligado num **nobreak**, com cabo de rede.
- Dê a ele um **IP fixo** na rede (reserva de DHCP no roteador). Ex.: `192.168.0.10`.
- Windows 10/11 ou Linux.

### Passo a passo (Windows)
1. Instale o **Node.js 22 LTS**.
2. Copie a pasta do VendAI para `C:\VendAI`.
3. Abra `C:\VendAI\instalar\windows` e dê dois cliques em **iniciar-vendai.bat**.
   Na primeira vez ele cria o arquivo `C:\VendAI\vendai-local.json` e mostra os endereços de acesso.
4. Feche a janela. Clique com o botão direito em **instalar-inicio-automatico.ps1** → **Executar com o PowerShell** (como Administrador).
   Isso faz o VendAI ligar junto com o Windows, reiniciar sozinho se cair e libera a porta no firewall.
5. Dê dois cliques em **criar-convite.bat**. Abra o link que aparecer no navegador do caixa e cadastre a loja e o dono.
6. Nos celulares/palms (na mesma rede Wi-Fi), abra o endereço mostrado (ex.: `http://192.168.0.10:8080`) e faça login.

### Passo a passo (Linux)
1. Instale o Node.js 22 LTS.
2. Copie a pasta para `/opt/vendai` e siga as instruções no topo de `instalar/linux/vendai.service`.
3. Criar convite: `cd /opt/vendai && sudo -u vendai node servidor/vendai-local.mjs convite`

### Configuração (`vendai-local.json`)
```json
{
  "porta": 8080,
  "dados": "./dados",
  "endereco_publico": "",
  "https": { "certificado": "", "chave": "" },
  "backup_horas": 6,
  "backup_manter": 30,
  "imprimir": true
}
```
- `dados`: banco, fotos e backups. **Faça cópia dessa pasta** (os backups automáticos ficam em `dados/backups`).
- Segredos (ex.: chave da IA) vão no arquivo `segredos.env`, na mesma pasta, com a linha `ANTHROPIC_API_KEY=...`. Nunca no código, nunca no grupo de WhatsApp.

### HTTPS (recomendado)
Sem HTTPS tudo funciona, mas o navegador não deixa instalar o VendAI como app no celular nem usar o modo offline do caixa.
O jeito limpo é usar um endereço da TAK Dev apontando para o IP interno:
1. No Cloudflare (DNS de takdev.com.br), crie um registro **A** `restaurante.vendai` → `192.168.0.10`, **nuvem cinza (DNS only)**.
2. Gere o certificado pelo desafio DNS (não precisa abrir porta):
   - Windows: **win-acme** (`wacs.exe`) com o plugin de DNS do Cloudflare;
   - Linux: `certbot` com o plugin `dns-cloudflare`.
   O token do Cloudflare usado nisso deve ter permissão **só de editar DNS da zona takdev.com.br** e fica guardado só nesse computador.
3. No `vendai-local.json`: `"porta": 443`, `"endereco_publico": "https://restaurante.vendai.takdev.com.br"` e os caminhos do certificado e da chave em `https`.
4. Os celulares passam a usar `https://restaurante.vendai.takdev.com.br` (só funciona dentro da rede do estabelecimento).

### Comandos úteis
- Trocar senha de um usuário: **trocar-senha.bat** (ou `node servidor/vendai-local.mjs senha email@exemplo.com`).
- Backup na hora: `node servidor/vendai-local.mjs backup`.

---

## 2. Impressoras térmicas

Cadastre em **Ajustes › Setores e impressoras**:
- **Setores** (ex.: Cozinha, Choperia, Bar): cada produto escolhe seu setor no cadastro.
- **Impressora de rede**: informe o IP (ex.: `192.168.0.50`) e a porta (quase sempre `9100`). Dê IP fixo para a impressora.
- **Impressora USB no Windows**: compartilhe a impressora (Propriedades › Compartilhamento, ex.: nome `COZINHA`) e use o caminho `\\localhost\COZINHA`. Ela precisa estar no mesmo computador do servidor (ou da ponte).
- Uma impressora com o destino **Caixa** imprime pré-contas e cupons.
- Use **Testar** depois de cadastrar. Se sair símbolo estranho no lugar de acento, desmarque "Imprimir acentos".

Quando um pedido é enviado (mesa, balcão ou pedido online aceito), sai uma via em cada impressora do setor dos itens.
Se uma impressora estiver desligada, o VendAI tenta de novo algumas vezes; depois aparece como **erro** em "Últimas impressões", com o botão **Reimprimir**.

---

## 3. Ponte de impressão (para quem usa a nuvem)

1. Instale o Node.js 22 LTS no computador do estabelecimento e copie a pasta do VendAI (basta `servidor`, `src`, `migrations` e `instalar`).
2. No VendAI, em **Ajustes › Setores e impressoras**, clique em **Gerar acesso para a ponte** e copie o texto mostrado.
3. Crie o arquivo `ponte.env` na pasta do VendAI e cole o texto (duas linhas: `VENDAI_SERVIDOR=...` e `VENDAI_PONTE_TOKEN=...`).
4. Dê dois cliques em **iniciar-ponte.bat**. Para ligar sozinha com o Windows, rode o `instalar-inicio-automatico.ps1` como Administrador com o parâmetro `-Ponte`.

A ponte só faz conexões de saída: não precisa de IP fixo nem de abrir porta no roteador.
Se o computador for trocado, clique em **Desligar** na ponte antiga e gere um acesso novo.
