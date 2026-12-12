# App Android — Feira Comercial

App da Play Store (`com.feiracomercial.app`). Abre www.feira-comercial.com em ecrã inteiro (Trusted Web Activity).

- **Compilação:** automática no GitHub (separador *Actions* → "App Android") sempre que algo muda nesta pasta, ou com *Run workflow*.
- **Resultado:** em cada compilação, em *Artifacts*: `.aab` (para a Play Console) e `.apk` (para instalar e testar).
- **Assinatura:** chave de upload guardada nos segredos do repositório (`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`). A chave nunca entra no código.
- **Ligação ao site:** `/.well-known/assetlinks.json` tem a impressão digital da chave de upload. Depois de ativar a "Assinatura de apps do Google Play", acrescentar lá também a impressão digital SHA-256 da chave de assinatura da Google (Play Console → Integridade da app).
- **Versão:** o número da compilação no GitHub (aumenta sozinho, como a Play Store exige).
