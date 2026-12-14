# App iPhone — Feira Comercial

App da App Store (`com.feiracomercial.app`), feita com Capacitor 9. Abre www.feira-comercial.com
(com `?fc_app=ios` e o marcador `FeiraComercialApp/ios` no user agent: o site entra em "modo app",
sem nada sobre pagamentos, como exige a regra 3.1.1 da Apple).

**Funções nativas** (regra 4.2 — a app não pode ser só um site):
- notificações nativas da Apple (mensagens, gostos, comentários, Lives) — `push_nativos` + função `push`;
- partilha pelo menu nativo do iPhone;
- deslizar do canto para voltar, puxar para atualizar (com vibração leve);
- ecrã próprio quando não há internet (`www/erro.html`);
- ícone, ecrã de arranque, permissões explicadas em português (câmara, microfone, fotos, localização).

**Compilação:** GitHub → Actions → "App iPhone". Compila sempre para o simulador e tira capturas.
Quando existirem os segredos da conta Apple (ver o topo de `.github/workflows/ios.yml`) também
assina e envia para o TestFlight.

**Notificações:** precisam da chave APNs (.p8) da conta Apple, guardada nos segredos da função
`push` do Supabase: `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`.

**Mudar algo no projeto:** `npm install` e depois `npx cap sync ios` (precisa do Node 24).
