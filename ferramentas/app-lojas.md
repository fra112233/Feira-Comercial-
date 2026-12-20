# Apps da Google Play e da App Store — regras de pagamento

A mensalidade das empresas pode ser paga de duas formas, e as duas estendem a mesma data (`perfis.assinatura_ate`):

- **Dentro das apps:** subscrição com renovação automática, comprada e cobrada pela própria loja
  (In-App Purchase da Apple, Google Play Billing). Ecrã `subscrever.html` + `compras.js`.
- **Fora das apps:** site, e-mail e WhatsApp, com M-Pesa, e-Mola e banco (SIMO), à BITWEB, SU, LDA.

As regras das lojas permitem as duas, desde que **dentro da app** só apareça a compra da loja:

| Onde | O que pode aparecer sobre a mensalidade |
|---|---|
| Site no navegador | Tudo (avisos, botão "Pagar", página Mensalidade, link pessoal) |
| App Android (Google Play) | Só a subscrição da Google Play (`subscrever.html`). **Nada** sobre M-Pesa, e-Mola, banco, preços do site ou links para pagar fora (a Google também proíbe "linguagem que encoraje" a pagar fora) |
| App iPhone (App Store) | Só a subscrição da App Store (`subscrever.html`). **Nada** sobre M-Pesa, e-Mola, banco, preços do site ou links para pagar fora (regra 3.1.1) |
| E-mail (fora da app) | Tudo, incluindo o botão com o link pessoal `pagar.html?c=…` (Apple 3.1.3 e Google permitem falar de outros meios de pagamento fora da app) |
| WhatsApp (fora da app) | Dados para pagar (valor, número/NIB, referência), **sem links** — a empresa responde com o código |

Uma empresa que pagou por M-Pesa usa a app normalmente até ao fim do período pago
(Apple 3.1.3(b) "Multiplatform Services": permitido porque a mesma subscrição também se vende dentro da app).

## Produtos nas lojas (os mesmos ids nas duas)

| Id do produto | Período |
|---|---|
| `fc_mensalidade_1m` | 1 mês |
| `fc_mensalidade_3m` | 3 meses |
| `fc_mensalidade_6m` | 6 meses |
| `fc_mensalidade_12m` | 12 meses |

- **App Store Connect:** um grupo de subscrições "Mensalidade" com estes 4 produtos (subscrições com renovação automática).
- **Play Console:** 4 subscrições separadas, cada uma com **um só** plano base com renovação automática
  (a Digital Goods API só vê o primeiro plano base de cada subscrição).
- Os preços definem-se em cada consola. A app mostra sempre o preço da loja, nunca o do site.

## Como funciona uma compra

1. `subscrever.html` (só em modo app) mostra os planos com o preço da loja.
2. iPhone: `ComprasPlugin.swift` (StoreKit 2) compra com `appAccountToken` = id da conta.
   Android: Digital Goods API + Payment Request (`com.google.androidbrowserhelper:billing`).
3. A app envia o id da compra à função `compras-loja`, que pergunta à Apple (App Store Server API)
   ou à Google (Play Developer API) e só então chama `aplicar_compra_loja` (migração 095).
   Na Google, a função também confirma ("acknowledge") a compra: sem isso a Google devolve o dinheiro em 3 dias.
4. Renovações, cancelamentos e reembolsos chegam por notificação da loja à mesma função `compras-loja`,
   que volta a perguntar o estado à loja. Um reembolso tira os dias dessa compra
   (mas não os pagos depois por M-Pesa).
5. Ao abrir a app, `FC.sincronizarCompras()` confirma em silêncio compras que ficaram por confirmar.

Quem tem uma subscrição da loja que se renova sozinha não recebe lembretes de pagamento
(e-mail e "Lembrar todas"): `subscricao_loja_renova()`.

## Configuração (uma vez)

**Supabase → Edge Functions → Secrets** da função `compras-loja` (publicada com `verify_jwt = false`):

- `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_KEY_P8`: App Store Connect → Utilizadores e acesso →
  Integrações → **Compras dentro da app** → gerar chave (.p8, só se descarrega uma vez).
- `GOOGLE_PLAY_CONTA`: JSON de uma conta de serviço do Google Cloud com acesso à Play Console
  (Play Console → Utilizadores e permissões → convidar o e-mail da conta de serviço com
  "Ver dados financeiros" e "Gerir encomendas e subscrições").
- `LOJA_NOTIF_CHAVE` (opcional): palavra secreta para o endereço das notificações da Google.

**Notificações das lojas** (endereço `https://bljnkwrhqnpawclybqrw.supabase.co/functions/v1/compras-loja`):

- App Store Connect → a app → Informações da app → **Notificações do servidor da App Store**:
  versão 2, o mesmo endereço em Produção e em Sandbox.
- Play Console → Monetizar → Configuração da monetização → **Notificações de programador em tempo real**:
  tópico Pub/Sub com uma subscrição *push* para o endereço (com `?chave=<LOJA_NOTIF_CHAVE>` se o segredo existir).

**Contas e contratos:** Apple → contrato "Paid Apps" assinado, dados bancários e fiscais preenchidos.
Google → perfil de pagamentos (conta de comerciante) da BITWEB.

## Como a app se identifica (obrigatório)

O site deteta a app em `FC.naApp()` (supabase-config.js). A app nativa tem de fazer **uma** destas coisas:

- **Recomendado (Capacitor, Android e iOS):** acrescentar ao user agent
  `FeiraComercialApp/android` ou `FeiraComercialApp/ios`
  (Capacitor: `appendUserAgent` em `capacitor.config`).
- **TWA (Bubblewrap) no Android:** abrir a primeira página com `?fc_app=android`
  (`startUrl: "/index.html?fc_app=android"`). Fica guardado só na sessão da app.

Sem isto, a app mostra os botões de pagamento do site e **é rejeitada**.

## Links que NÃO podem abrir na app

Se a app apanhar os links do domínio (Android App Links / iOS Universal Links), excluir:

- `/pagar.html` (link pessoal de pagamento, enviado por WhatsApp e e-mail)
- `/mensalidade.html`

Esses links têm de abrir no navegador. (Dentro da app, `mensalidade.html` passa para `subscrever.html`.)

## Notificações e avisos

- A função `push` **não envia** como notificação do telemóvel os avisos `gratis_fim`, `mensalidade_fim`,
  `convite_aceite`, `convite_premio`, `cobranca` nem textos "Pague … MT" (chegariam às apps).
- Nas apps, o sino também esconde esses avisos (`FC.notifPagamento`) e não os conta.
- Quando a empresa não pode publicar, a app mostra: "A subscrição da sua empresa terminou. Subscreva na app
  para voltar a publicar." (`FC.txtSemMensalidade`) e leva a `subscrever.html`. Texto só do site: classe `so-site`.
- `bloquear_sem_pagamento` pode ser ligado a qualquer momento: dentro das apps a empresa consegue subscrever.
  Na revisão, dizer nas notas que as contas de empresa têm subscrição e dar uma conta de teste.

## Lembretes fora da app (já prontos)

- **WhatsApp (sem links, contra burlas):** painel → Mensalidades → botão WhatsApp de cada empresa. A empresa responde com o código
  da transação e a Equipa carrega em "Registar pagamento" (confirma e emite o recibo).
- **E-mail automático:** função `lembrete-mensalidade` + tarefa diária às 07:23 de Maputo.
  Fica ativa quando se puser o segredo `RESEND_API_KEY` no Supabase (e o domínio verificado no Resend).
- **Chat da app ("Lembrar todas" no painel):** mensagem sem link, marcada `aviso = 'mensalidade'`;
  nas apps (Android e iPhone) não aparece.
