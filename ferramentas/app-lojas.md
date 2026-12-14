# Apps da Google Play e da App Store — regras de pagamento

A mensalidade das empresas paga-se **só no site** (M-Pesa, e-Mola, banco), à BITWEB, SU, LDA.
As apps das lojas não vendem nada. Para respeitar as regras:

| Onde | O que pode aparecer sobre a mensalidade |
|---|---|
| Site no navegador | Tudo (avisos, botão "Pagar", página Mensalidade, link pessoal) |
| App Android (Google Play) | **Nada** sobre mensalidade, preços ou pagamentos (a Google também proíbe "linguagem que encoraje" a pagar fora) |
| App iPhone (App Store) | **Nada** sobre mensalidade, preços ou pagamentos |
| E-mail (fora da app) | Tudo, incluindo o botão com o link pessoal `pagar.html?c=…` |
| WhatsApp (fora da app) | Dados para pagar (valor, número/NIB, referência), **sem links** — a empresa responde com o código |

## Como a app se identifica (obrigatório)

O site deteta a app em `FC.naApp()` (supabase-config.js). A app nativa tem de fazer **uma** destas coisas:

- **Recomendado (Capacitor, Android e iOS):** acrescentar ao user agent
  `FeiraComercialApp/android` ou `FeiraComercialApp/ios`
  (Capacitor: `appendUserAgent` em `capacitor.config`).
- **TWA (Bubblewrap) no Android:** abrir a primeira página com `?fc_app=android`
  (`startUrl: "/index.html?fc_app=android"`). Fica guardado só na sessão da app.

Sem isto, a app mostra os botões de pagamento e **é rejeitada**.

## Links que NÃO podem abrir na app

Se a app apanhar os links do domínio (Android App Links / iOS Universal Links), excluir:

- `/pagar.html` (link pessoal de pagamento, enviado por WhatsApp e e-mail)
- `/mensalidade.html`

Esses links têm de abrir no navegador. (Dentro da app, estas páginas mostram só uma mensagem.)

## Notificações e avisos

- A função `push` **não envia** como notificação do telemóvel os avisos `gratis_fim`, `mensalidade_fim`,
  `convite_aceite`, `convite_premio`, `cobranca` nem textos "Pague … MT" (chegariam às apps).
- Nas apps, o sino também esconde esses avisos (`FC.notifPagamento`) e não os conta.
- Quando a empresa não pode publicar, a app mostra só: "Esta função não está disponível para a sua conta
  de empresa neste momento." (`FC.txtSemMensalidade`). Texto só do site: classe `so-site`.
- Não ligar `bloquear_sem_pagamento` antes de as apps estarem aprovadas (a revisão poderia ver bloqueios).

## Lembretes fora da app (já prontos)

- **WhatsApp (sem links, contra burlas):** painel → Mensalidades → botão WhatsApp de cada empresa. A empresa responde com o código
  da transação e a Equipa carrega em "Registar pagamento" (confirma e emite o recibo).
- **E-mail automático:** função `lembrete-mensalidade` + tarefa diária às 07:23 de Maputo.
  Fica ativa quando se puser o segredo `RESEND_API_KEY` no Supabase (e o domínio verificado no Resend).
- **Chat da app ("Lembrar todas" no painel):** mensagem sem link, marcada `aviso = 'mensalidade'`;
  nas apps (Android e iPhone) não aparece.
