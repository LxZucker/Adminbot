# ZuckerBot Admin

Bot administrativo do projeto **ZuckerBots**.

Conecta da mesma forma que o bot comum (pelo painel do site: https://zucker-bots.vercel.app).  
Usa o mesmo sistema de pairing, prefixo, número do dono e comandos cadastrados no painel.

## Funcionalidades extras

### Modo automático (`/autoon` e `/autooff`)

Somente o **dono** pode ligar/desligar.

Quando **ligado**, em toda mensagem recebida no **privado**:

1. O bot consulta se o número já é cliente (via API admin).
2. Se for **cliente**:
   - Envia mensagem de boas-vindas com o nome da conta.
   - Se tiver várias contas no mesmo número, lista todas.
   - Disponibiliza `/Renovar` e `/Suporte`.
3. Se **não for cliente**:
   - Envia convite com `/Participar` e `/Suporte`.
4. A mensagem de boas-vindas só é reenviada a cada **2 horas** por número.
5. Comandos especiais têm espaçamento de **2 segundos** para evitar spam.

#### Comandos para clientes / interessados

| Comando | Descrição |
|---------|-----------|
| `/Participar` | Envia o link do site e notifica o dono (possível novo cliente). |
| `/Renovar 7` ou `/Renovar 30` | Informa valores (R$ 13 / R$ 30), envia chave Pix `13998070090` e aguarda PDF do comprovante. Ao receber o PDF, credita os dias automaticamente. |
| `/Suporte mensagem` | Abre ticket e envia para o privado do dono (com nome + número + texto). |

### Comandos administrativos (somente dono)

| Comando | Descrição |
|---------|-----------|
| `/admin` | Lista os comandos administrativos |
| `/autoon` | Liga o atendimento automático no PV |
| `/autooff` | Desliga o atendimento automático |
| `/clientes` | Lista usuários, validade e status |
| `/suspender :nome ;minutos ;motivo` | Suspende a conta |
| `/banir :nome` | Exclui a conta permanentemente |
| `/desvincular :nome` | Força desconexão do bot da conta |
| `/validade :nome ;dias` | Adiciona dias de validade |

Outras pessoas **não recebem resposta** nesses comandos.

## Configuração necessária

Para os comandos administrativos e a detecção de clientes funcionarem, defina as variáveis de ambiente:

```bash
export ADMIN_USERNAME="seu_usuario_admin"
export ADMIN_PASSWORD="sua_senha_admin"
# opcional (padrão já aponta para o servidor):
# export ZUCKER_ADMIN_API_URL="https://zuckerbotadm.duckdns.org:28443/api/admin"
```

Essas credenciais são as mesmas usadas no painel administrativo web.

## Instalação / uso

1. Copie esta pasta para o local onde roda o bot (Termux, VPS, etc.).
2. Instale as dependências (se ainda não tiver `node_modules`):

```bash
npm install
```

3. Configure as variáveis de ambiente acima.
4. Inicie normalmente (o mesmo fluxo de pairing do painel):

```bash
npm start
# ou
node dados/src/.scripts/start.js
```

5. No painel do site, faça o pairing deste bot como qualquer outro.
6. No WhatsApp do dono, envie `/autoon` para ativar o atendimento automático.

## Observações

- O bot continua obedecendo o prefixo, o número do dono e os comandos cadastrados no painel.
- A lógica de auto-reply configurada no painel continua funcionando em paralelo.
- O PDF do comprovante precisa ser enviado como **documento** (não como imagem) na mesma conversa após o `/Renovar`.
- Em caso de falha na API admin (credenciais erradas, servidor offline), o bot trata a pessoa como não-cliente e registra o erro no console.

---

Projeto: [ZuckerBots](https://zucker-bots.vercel.app)
