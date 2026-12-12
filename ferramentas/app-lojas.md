# Apps da Google Play e da App Store — regras de pagamento

A mensalidade das empresas paga-se **só no site** (M-Pesa, e-Mola, banco), à BITWEB, SU, LDA.
As apps das lojas não vendem nada. Para respeitar as regras:

| Onde | O que pode aparecer sobre a mensalidade |
|---|---|
| Site no navegador | Tudo (avisos, botão "Pagar", página Mensalidade, link pessoal) |
| App Android (Google Play) | Só **texto** ("pode renová-la no nosso site, feira-comercial.com"), **sem links nem botões** |
| App iPhone (App Store) | **Nada** sobre pagamentos dentro da app |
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

## Notificações push nativas (quando forem feitas)

- iPhone: **não enviar** notificações dos tipos `gratis_fim`, `mensalidade_fim` e `convite*`.
- Android: podem ir, mas ao tocar abrem o início (`index.html`), nunca a página de pagamento.

## Lembretes fora da app (já prontos)

- **WhatsApp (sem links, contra burlas):** painel → Mensalidades → botão WhatsApp de cada empresa. A empresa responde com o código
  da transação e a Equipa carrega em "Registar pagamento" (confirma e emite o recibo).
- **E-mail automático:** função `lembrete-mensalidade` + tarefa diária às 07:23 de Maputo.
  Fica ativa quando se puser o segredo `RESEND_API_KEY` no Supabase (e o domínio verificado no Resend).
- **Chat da app ("Lembrar todas" no painel):** mensagem sem link, marcada `aviso = 'mensalidade'`;
  na app iPhone não aparece.
