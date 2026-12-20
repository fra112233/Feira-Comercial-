// Feira Comercial — mensalidade comprada dentro das apps (App Store e Google Play).
//
// Três tipos de pedido chegam aqui (verify_jwt = false: cada um é verificado à sua maneira):
//  1. A app pede para confirmar uma compra (com a sessão da pessoa no Authorization):
//       POST {loja: "apple", transacao: "<transactionId>"}
//       POST {loja: "google", token: "<purchaseToken>", produto: "<id do produto>"}
//  2. Notificações da Apple (App Store Server Notifications V2): POST {signedPayload}
//  3. Notificações da Google (Real-time developer notifications, Pub/Sub push): POST {message: {data}}
//
// Nada do que o telemóvel ou a notificação dizem é aceite sem mais: em todos os casos o estado da
// compra é pedido diretamente à Apple (App Store Server API) ou à Google (Google Play Developer API),
// e só então a mensalidade é estendida (função aplicar_compra_loja, migração 095).
//
// Segredos (Supabase → Edge Functions → Secrets):
//   APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID, APPLE_IAP_KEY_P8   chave "In-App Purchase" da App Store Connect
//   GOOGLE_PLAY_CONTA                                          JSON da conta de serviço com acesso à Play Console
//   LOJA_NOTIF_CHAVE (opcional)                                se existir, a Google tem de chamar ...?chave=<valor>
import { createClient } from "jsr:@supabase/supabase-js@2";
import { importPKCS8, SignJWT } from "npm:jose@5";

const PACOTE = "com.feiracomercial.app";   // bundle id (Apple) e package name (Google)
// os mesmos ids de produto nas duas lojas
const PRODUTOS = ["fc_mensalidade_1m", "fc_mensalidade_3m", "fc_mensalidade_6m", "fc_mensalidade_12m"];

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

class Recusa extends Error {
  constructor(msg: string, public estado = 400) { super(msg); }
}

// parte do meio de um JWS (só para ler ids; a verdade vem sempre da API da loja)
function lerJws(jws: string): Record<string, any> {
  const p = String(jws || "").split(".")[1];
  if (!p) throw new Recusa("JWS inválido");
  const b = atob(p.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((p.length + 3) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
}
const data = (ms: unknown) => (ms ? new Date(Number(ms)).toISOString() : null);

// ───────────────────────── Apple (App Store Server API) ─────────────────────────
const APPLE_PROD = "https://api.storekit.itunes.apple.com";
const APPLE_SANDBOX = "https://api.storekit-sandbox.itunes.apple.com";
let appleChave: CryptoKey | null = null;

async function appleToken() {
  const kid = Deno.env.get("APPLE_IAP_KEY_ID"), iss = Deno.env.get("APPLE_IAP_ISSUER_ID"), p8 = Deno.env.get("APPLE_IAP_KEY_P8");
  if (!kid || !iss || !p8) throw new Recusa("As compras da App Store ainda não estão configuradas.", 503);
  appleChave ??= await importPKCS8(p8.replace(/\\n/g, "\n").trim(), "ES256");
  return await new SignJWT({ bid: PACOTE })
    .setProtectedHeader({ alg: "ES256", kid, typ: "JWT" })
    .setIssuer(iss).setAudience("appstoreconnect-v1").setIssuedAt().setExpirationTime("10m")
    .sign(appleChave);
}

// Produção primeiro; as compras de teste (TestFlight e revisão da Apple) estão no Sandbox.
async function appleGet(caminho: string) {
  const tok = await appleToken();
  for (const [base, ambiente] of [[APPLE_PROD, "Production"], [APPLE_SANDBOX, "Sandbox"]]) {
    const r = await fetch(base + caminho, { headers: { Authorization: "Bearer " + tok } });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`Apple ${r.status}: ${await r.text()}`);
    return { dados: await r.json(), ambiente };
  }
  throw new Recusa("A App Store não encontrou esta compra.", 404);
}

// estado atual da subscrição a que pertence a transação
async function appleEstado(transacao: string) {
  if (!/^\d{1,30}$/.test(transacao)) throw new Recusa("Transação inválida.");
  const { dados, ambiente } = await appleGet("/inApps/v1/subscriptions/" + transacao);
  let ultima: any = null;
  for (const g of dados.data ?? []) for (const t of g.lastTransactions ?? []) {
    const tx = lerJws(t.signedTransactionInfo);
    if (!ultima || Number(tx.expiresDate || 0) > Number(ultima.tx.expiresDate || 0)) {
      ultima = { tx, status: t.status, ren: t.signedRenewalInfo ? lerJws(t.signedRenewalInfo) : {} };
    }
  }
  if (!ultima) throw new Recusa("A App Store não devolveu esta subscrição.", 404);
  const { tx, status, ren } = ultima;
  if (tx.bundleId !== PACOTE) throw new Recusa("Compra de outra app.");
  if (!PRODUTOS.includes(tx.productId)) throw new Recusa("Produto desconhecido: " + tx.productId);
  // 1 ativa · 2 expirada · 3 a tentar cobrar · 4 período de tolerância · 5 reembolsada/revogada
  let expira = data(tx.expiresDate);
  let estado = "expirada";
  if (status === 5 || tx.revocationDate) estado = "reembolsada";
  else if (status === 1) estado = ren.autoRenewStatus === 0 ? "cancelada" : "ativa";
  else if (status === 4) { estado = "ativa"; expira = data(ren.gracePeriodExpiresDate) ?? expira; }
  return {
    loja: "apple", produto: tx.productId, original: String(tx.originalTransactionId), transacao: String(tx.transactionId),
    token: null, expira, estado, renova: ren.autoRenewStatus !== 0, ambiente: tx.environment || ambiente,
    conta: tx.appAccountToken ? String(tx.appAccountToken).toLowerCase() : null, ligado: null,
  };
}

// ───────────────────────── Google (Play Developer API) ─────────────────────────
let googleAcesso: { token: string; ate: number } | null = null;

async function googleToken() {
  if (googleAcesso && googleAcesso.ate > Date.now() + 60_000) return googleAcesso.token;
  const txt = Deno.env.get("GOOGLE_PLAY_CONTA");
  if (!txt) throw new Recusa("As compras da Google Play ainda não estão configuradas.", 503);
  const conta = JSON.parse(txt);
  const chave = await importPKCS8(conta.private_key, "RS256");
  const asser = await new SignJWT({ scope: "https://www.googleapis.com/auth/androidpublisher" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(conta.client_email).setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt().setExpirationTime("30m").sign(chave);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: asser }),
  });
  if (!r.ok) throw new Error(`Google OAuth ${r.status}: ${await r.text()}`);
  const j = await r.json();
  googleAcesso = { token: j.access_token, ate: Date.now() + Number(j.expires_in || 3000) * 1000 };
  return googleAcesso.token;
}

const API_PLAY = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACOTE}/purchases`;

async function googleEstado(token: string, revogada = false) {
  if (!/^[\w.\-]{20,600}$/.test(token)) throw new Recusa("Token inválido.");
  const acesso = await googleToken();
  const r = await fetch(`${API_PLAY}/subscriptionsv2/tokens/${token}`, { headers: { Authorization: "Bearer " + acesso } });
  if (r.status === 404 || r.status === 410) throw new Recusa("A Google Play não encontrou esta compra.", 404);
  if (!r.ok) throw new Error(`Google ${r.status}: ${await r.text()}`);
  const s = await r.json();
  const item = (s.lineItems ?? []).find((l: any) => PRODUTOS.includes(l.productId));
  if (!item) throw new Recusa("Produto desconhecido.");
  const mapa: Record<string, string> = {
    SUBSCRIPTION_STATE_ACTIVE: "ativa", SUBSCRIPTION_STATE_IN_GRACE_PERIOD: "ativa",
    SUBSCRIPTION_STATE_CANCELED: "cancelada", SUBSCRIPTION_STATE_PENDING: "pendente",
  };
  const estado = revogada ? "reembolsada" : (mapa[s.subscriptionState] ?? "expirada");
  // a Google devolve o dinheiro e cancela se a compra não for confirmada em 3 dias
  if (s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING" && (estado === "ativa" || estado === "cancelada")) {
    const a = await fetch(`${API_PLAY}/subscriptions/${item.productId}/tokens/${token}:acknowledge`, {
      method: "POST", headers: { Authorization: "Bearer " + acesso, "Content-Type": "application/json" }, body: "{}",
    });
    if (!a.ok) console.warn("acknowledge", a.status, await a.text());
  }
  return {
    loja: "google", produto: item.productId, original: token, transacao: s.latestOrderId ?? null, token,
    expira: item.expiryTime ?? null, estado, renova: !!item.autoRenewingPlan?.autoRenewEnabled,
    ambiente: s.testPurchase ? "teste" : "Production", conta: null, ligado: s.linkedPurchaseToken ?? null,
  };
}

// ───────────────────────── gravar ─────────────────────────
// deno-lint-ignore no-explicit-any
async function aplicar(c: any, empresa: string | null) {
  const { data, error } = await sb.rpc("aplicar_compra_loja", {
    p_loja: c.loja, p_empresa: empresa, p_produto: c.produto, p_original: c.original, p_transacao: c.transacao,
    p_token: c.token, p_expira: c.expira, p_estado: c.estado, p_renova: c.renova, p_ambiente: c.ambiente,
    p_ligado: c.ligado,
  });
  if (error) {
    if (error.code === "P0001") throw new Recusa(error.message, 409);
    throw error;
  }
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  const corpo = await req.json().catch(() => ({}));
  try {
    // 2) notificação da Apple
    if (corpo.signedPayload) {
      const n = lerJws(corpo.signedPayload);
      if (n.notificationType === "TEST") return json({ ok: true });
      const info = n.data?.signedTransactionInfo ? lerJws(n.data.signedTransactionInfo) : null;
      if (!info?.transactionId) return json({ ok: true, ignorado: n.notificationType });
      const c = await appleEstado(String(info.transactionId));
      return json(await aplicar(c, c.conta));
    }

    // 3) notificação da Google (Pub/Sub)
    if (corpo.message) {
      const chave = Deno.env.get("LOJA_NOTIF_CHAVE");
      if (chave && new URL(req.url).searchParams.get("chave") !== chave) return json({ erro: "chave" }, 403);
      const m = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(corpo.message.data || ""), (x) => x.charCodeAt(0))) || "{}");
      if (m.packageName && m.packageName !== PACOTE) return json({ ok: true, ignorado: "outra app" });
      const sn = m.subscriptionNotification, vp = m.voidedPurchaseNotification;
      if (sn?.purchaseToken) {
        // 12 = SUBSCRIPTION_REVOKED (reembolso)
        return json(await aplicar(await googleEstado(sn.purchaseToken, sn.notificationType === 12), null));
      }
      if (vp?.purchaseToken) return json(await aplicar(await googleEstado(vp.purchaseToken, true), null));
      return json({ ok: true, ignorado: "sem compra" });   // testNotification e outros
    }

    // 1) pedido da app, com a sessão da pessoa
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user }, error } = await sb.auth.getUser(jwt);
    if (error || !user) return json({ erro: "Sessão inválida. Entre outra vez." }, 401);

    if (corpo.loja === "apple") {
      const c = await appleEstado(String(corpo.transacao || ""));
      // a app iPhone compra sempre com appAccountToken = id da conta: outra conta não pode usar esta compra
      if (c.conta && c.conta !== user.id.toLowerCase()) throw new Recusa("Esta compra pertence a outra conta da Feira Comercial.", 409);
      return json(await aplicar(c, user.id));
    }
    if (corpo.loja === "google") {
      const c = await googleEstado(String(corpo.token || ""));
      if (corpo.produto && corpo.produto !== c.produto) throw new Recusa("O produto não corresponde à compra.");
      return json(await aplicar(c, user.id));
    }
    return json({ erro: "Pedido desconhecido." }, 400);
  } catch (e) {
    if (e instanceof Recusa) return json({ erro: e.message }, e.estado);
    console.error(e);
    return json({ erro: "Não foi possível confirmar a compra. Tente outra vez daqui a pouco." }, 500);
  }
});
