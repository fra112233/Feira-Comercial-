// Feira Comercial — notificações push (mensagens novas e atividade do sino 🔔).
//
// GET                 → devolve a chave pública (o navegador precisa dela para se registar).
//                       Na primeira chamada cria as chaves VAPID e guarda-as em push_segredo.
// POST {mensagem: id} → chamado pela base de dados quando chega uma mensagem nova
//                       (com o cabeçalho x-push-token); envia o aviso a todos os
//                       aparelhos do destinatário e apaga os que já não existem.
// POST {notificacao: id} → chamado quando há um aviso novo no sino (gosto, comentário,
//                       seguidor, publicação/vídeo/Live de quem segue).
// Os textos saem no idioma de quem recebe (perfis.idioma: pt ou en).
//
// App iPhone: os aparelhos ficam em push_nativos e recebem pela Apple (APNs).
// Só fica ativo quando estes segredos existirem (Supabase → Edge Functions → Secrets):
//   APNS_KEY_P8 (conteúdo do ficheiro .p8), APNS_KEY_ID, APNS_TEAM_ID
//   APNS_TOPIC (opcional, por omissão com.feiracomercial.app), APNS_SANDBOX=1 (só para testes no Xcode)
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CONTACTO = "mailto:suporte@feira-comercial.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

let cache: { token: string; chaves: CryptoKeyPair; publica: string; servidor: webpush.ApplicationServer } | null = null;

async function carregar() {
  if (cache) return cache;
  let { data: seg, error } = await sb.from("push_segredo").select("token, vapid").eq("id", 1).maybeSingle();
  if (error || !seg) throw new Error("push_segredo em falta: " + (error?.message ?? "corra a migração 015"));
  if (!seg.vapid) {
    // primeira vez: criar as chaves (só grava se ainda ninguém gravou)
    const novas = await webpush.generateVapidKeys({ extractable: true });
    const exportadas = await webpush.exportVapidKeys(novas);
    await sb.from("push_segredo").update({ vapid: exportadas }).eq("id", 1).is("vapid", null);
    ({ data: seg } = await sb.from("push_segredo").select("token, vapid").eq("id", 1).maybeSingle());
  }
  const chaves = await webpush.importVapidKeys(seg!.vapid, { extractable: false });
  const publica = await webpush.exportApplicationServerKey(chaves);
  const servidor = await webpush.ApplicationServer.new({ contactInformation: CONTACTO, vapidKeys: chaves });
  cache = { token: seg!.token, chaves, publica, servidor };
  return cache;
}

function resumo(m: { content: string | null; media_type: string | null; file_url: string | null }, en = false) {
  const t = (m.content || "").trim();
  if (t) return t.length > 110 ? t.slice(0, 107) + "…" : t;
  const tipo = (m.media_type || "").toLowerCase();
  if (tipo.startsWith("image")) return en ? "📷 Photo" : "📷 Foto";
  if (tipo.startsWith("video")) return en ? "🎥 Video" : "🎥 Vídeo";
  if (tipo.startsWith("audio")) return en ? "🎤 Voice message" : "🎤 Mensagem de voz";
  if (m.file_url) return en ? "📎 File" : "📎 Ficheiro";
  return en ? "New message" : "Nova mensagem";
}

// idioma de quem recebe o aviso (pt por omissão)
async function idiomaDe(uid: string) {
  const { data } = await sb.from("perfis").select("idioma").eq("id", uid).maybeSingle();
  return data?.idioma === "en";
}

const TEXTOS: Record<string, string> = {
  gosto: "gostou da sua publicação",
  comentario: "comentou a sua publicação",
  resposta: "respondeu ao seu comentário",
  seguir: "começou a segui-lo",
  publicacao: "publicou:",
  video: "publicou um vídeo novo",
  gosto_video: "gostou do seu vídeo",
  comentario_video: "comentou o seu vídeo",
  live: "está em direto agora 🔴",
  avaliacao: "avaliou a sua empresa",
  resposta_avaliacao: "respondeu à sua avaliação",
  convite_aceite: "criou conta com o seu convite",
  convite_premio: "pagou a mensalidade: ganhou dias grátis",
  marco_publicacao: "🎉 Parabéns! A sua primeira publicação está no ar.",
  marco_seguidor: "🎉 Parabéns! Tem o seu primeiro seguidor.",
  marco_mensagem: "💬 Recebeu a sua primeira mensagem. Responda depressa!",
  gratis_fim: "— os seus dias grátis acabaram ⏰",
  mensalidade_fim: "— a sua mensalidade terminou ⏰",
  oferta_guardado: "pôs em oferta algo que guardou ⚡",
  oferta_loja: "fez uma oferta para si ⚡",
  resumo_semanal: "— o seu resumo da semana 📰",
  travao: "🛑 Travão automático: conta posta em revisão",
  numero_proibido: "🚫 enviou um número de uma conta suspensa",
  numero_denunciado: "🚩 número denunciado pela comunidade:",
  numero_no_perfil: "🚫 número da lista de burlas num perfil:",
  mesmo_aparelho: "📱 usa o mesmo aparelho de uma conta suspensa:",
  candidatura: "candidatou-se à sua vaga 📥",
  anuncio_revisao: "— o seu anúncio foi escondido para revisão 🔍",
};
const TEXTOS_EN: Record<string, string> = {
  gosto: "liked your post",
  comentario: "commented on your post",
  resposta: "replied to your comment",
  seguir: "started following you",
  publicacao: "posted:",
  video: "posted a new video",
  gosto_video: "liked your video",
  comentario_video: "commented on your video",
  live: "is live now 🔴",
  avaliacao: "reviewed your business",
  resposta_avaliacao: "replied to your review",
  convite_aceite: "created an account with your invite",
  convite_premio: "paid the subscription: you earned free days",
  marco_publicacao: "🎉 Congratulations! Your first post is live.",
  marco_seguidor: "🎉 Congratulations! You have your first follower.",
  marco_mensagem: "💬 You received your first message. Reply quickly!",
  gratis_fim: "— your free days are over ⏰",
  mensalidade_fim: "— your subscription has ended ⏰",
  oferta_guardado: "put something you saved on sale ⚡",
  oferta_loja: "made an offer for you ⚡",
  resumo_semanal: "— your weekly summary 📰",
  travao: "🛑 Automatic brake: account put under review",
  numero_proibido: "🚫 sent a number from a suspended account",
  numero_denunciado: "🚩 number reported by the community:",
  numero_no_perfil: "🚫 scam-list number on a profile:",
  mesmo_aparelho: "📱 uses the same device as a suspended account:",
  candidatura: "applied to your job 📥",
  anuncio_revisao: "— your ad was hidden for review 🔍",
};

// ---------- Apple (APNs) ----------
type Nativo = { id: number; token: string; plataforma: string };
const APNS = {
  p8: Deno.env.get("APNS_KEY_P8") ?? "",
  kid: Deno.env.get("APNS_KEY_ID") ?? "",
  team: Deno.env.get("APNS_TEAM_ID") ?? "",
  topic: Deno.env.get("APNS_TOPIC") || "com.feiracomercial.app",
  host: Deno.env.get("APNS_SANDBOX") === "1" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com",
};
const apnsAtivo = () => !!(APNS.p8 && APNS.kid && APNS.team);
let apnsJwt: { token: string; criado: number } | null = null;

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

// a Apple aceita o mesmo token durante 1 hora; renovamos aos 50 minutos
async function tokenApns() {
  if (apnsJwt && Date.now() - apnsJwt.criado < 50 * 60 * 1000) return apnsJwt.token;
  const pem = APNS.p8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cab = b64url(JSON.stringify({ alg: "ES256", kid: APNS.kid }));
  const corpo = b64url(JSON.stringify({ iss: APNS.team, iat: Math.floor(Date.now() / 1000) }));
  const ass = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, new TextEncoder().encode(cab + "." + corpo));
  apnsJwt = { token: cab + "." + corpo + "." + b64url(ass), criado: Date.now() };
  return apnsJwt.token;
}

async function enviarApns(aparelhos: Nativo[], aviso: { title: string; body: string; tag: string; url: string; badge?: number }) {
  const ios = aparelhos.filter((a) => a.plataforma === "ios");
  if (!ios.length || !apnsAtivo()) return { enviados: 0, removidos: 0 };
  let enviados = 0;
  const mortos: number[] = [];
  const jwt = await tokenApns();
  const corpo = JSON.stringify({
    // badge: número no ícone da app = mensagens + avisos por ler (a app limpa-o quando é aberta)
    aps: { alert: { title: aviso.title, body: aviso.body }, sound: "default", "thread-id": aviso.tag, ...(aviso.badge ? { badge: Math.min(aviso.badge, 99) } : {}) },
    url: aviso.url,
  });
  await Promise.all(ios.map(async (a) => {
    try {
      const r = await fetch(APNS.host + "/3/device/" + a.token, {
        method: "POST",
        headers: {
          authorization: "bearer " + jwt,
          "apns-topic": APNS.topic,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400),
          "apns-collapse-id": aviso.tag.slice(0, 64),
          "content-type": "application/json",
        },
        body: corpo,
      });
      if (r.ok) { enviados++; return; }
      const motivo = (await r.json().catch(() => ({})))?.reason ?? "";
      if (r.status === 410 || motivo === "BadDeviceToken" || motivo === "Unregistered" || motivo === "DeviceTokenNotForTopic") mortos.push(a.id);
      else {
        if (r.status === 403) apnsJwt = null;   // token da Apple recusado: cria outro na próxima vez
        console.warn("apns falhou", r.status, motivo);
      }
    } catch (e) { console.warn("apns falhou", String(e)); }
  }));
  if (mortos.length) await sb.from("push_nativos").delete().in("id", mortos);
  return { enviados, removidos: mortos.length };
}

// mensagens + avisos por ler (para o número no ícone da app iPhone)
async function porLer(uid: string): Promise<number> {
  const [{ count: m }, { count: n }] = await Promise.all([
    sb.from("messages").select("id", { count: "exact", head: true }).eq("receiver_id", uid).is("read_at", null).eq("deleted", false).eq("cleared_by_receiver", false),
    sb.from("notificacoes").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("lida", false),
  ]);
  return (m ?? 0) + (n ?? 0);
}

// envia para os navegadores e para a app iPhone, e soma os resultados
async function enviarTudo(cfg: Cfg, subs: Sub[], nativos: Nativo[], aviso: { title: string; body: string; icon: string; tag: string; url: string; count: number; badge?: number }) {
  const [web, app] = await Promise.all([
    subs.length ? enviar(cfg, subs, JSON.stringify(aviso)) : Promise.resolve({ enviados: 0, removidos: 0 }),
    enviarApns(nativos, aviso),
  ]);
  return { enviados: web.enviados + app.enviados, removidos: web.removidos + app.removidos, app: app.enviados };
}

type Sub = { id: number; endpoint: string; p256dh: string; auth: string };
type Cfg = Awaited<ReturnType<typeof carregar>>;

async function enviar(cfg: Cfg, subs: Sub[], aviso: string) {
  let enviados = 0;
  const mortos: number[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      const sub = cfg.servidor.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } });
      await sub.pushTextMessage(aviso, { urgency: webpush.Urgency.High, ttl: 86400 });
      enviados++;
    } catch (e) {
      if (e instanceof webpush.PushMessageError && (e.isGone() || e.response.status === 404)) mortos.push(s.id);
      else console.warn("push falhou", String(e));
    }
  }));
  if (mortos.length) await sb.from("push_subscricoes").delete().in("id", mortos);
  return { enviados, removidos: mortos.length };
}

async function avisoAtividade(cfg: Cfg, id: number) {
  const { data: n } = await sb.from("notificacoes")
    .select("id, user_id, autor_id, tipo, post_id, video_id, live_id, texto, lida")
    .eq("id", id).maybeSingle();
  if (!n || n.lida) return json({ ok: true, ignorado: "sem aviso" });
  // avisos sobre a mensalidade não vão como notificação do telemóvel: chegariam também às apps
  // (Google Play e App Store não deixam falar de pagamentos fora da loja). Seguem por e-mail e no site.
  if (/^(gratis_fim|mensalidade_fim|convite_aceite|convite_premio|cobranca)$/.test(n.tipo) || /^Pague \d+ MT/.test(n.texto || "")) {
    return json({ ok: true, ignorado: "mensalidade" });
  }
  const [{ data: subs }, { data: nativos }, { data: autor }, { count }] = await Promise.all([
    sb.from("push_subscricoes").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id),
    sb.from("push_nativos").select("id, token, plataforma").eq("user_id", n.user_id),
    sb.from("perfis").select("full_name, avatar_url").eq("id", n.autor_id).maybeSingle(),
    sb.from("notificacoes").select("id", { count: "exact", head: true }).eq("user_id", n.user_id).eq("lida", false),
  ]);
  if (!subs?.length && !nativos?.length) return json({ ok: true, enviados: 0 });
  const en = await idiomaDe(n.user_id);
  const nome = autor?.full_name || (en ? "Someone" : "Alguém");
  const url = n.tipo === "marco_mensagem" ? "/mensagen.html"
    : n.tipo === "marco_seguidor" ? "/perfil.html"
    : n.tipo === "avaliacao" ? "/perfil.html#avaliacoes"
    : n.tipo === "resposta_avaliacao" ? "/perfil.html?id=" + n.autor_id + "#avaliacoes"
    : n.tipo.startsWith("convite") ? "/mensalidade.html#convites"
    : n.tipo === "gratis_fim" || n.tipo === "mensalidade_fim" ? "/mensalidade.html"
    : n.tipo === "resumo_semanal" ? "/index.html"
    : n.tipo === "travao" ? "/admin.html"
    : n.tipo.startsWith("numero_") || n.tipo === "mesmo_aparelho" ? "/admin.html#suspeitos"
    : n.tipo === "candidatura" || n.tipo === "anuncio_revisao" ? "/anuncio.html?meus=1"
    : n.post_id ? "/index.html?post=" + n.post_id
    : n.video_id ? "/videos.html?v=" + n.video_id
    : n.live_id ? "/live.html?id=" + n.live_id
    : "/perfil.html?id=" + n.autor_id;
  let extra = (n.texto || "").trim();
  const oferta = n.tipo === "publicacao" && extra.startsWith("⚡");
  if (en) extra = extra.replace(/^(\d+) candidaturas? novas? · Vaga /, (_m: string, k: string) => k + (k === "1" ? " new application" : " new applications") + " · Job ").replace(/^Anúncio «/, "Ad «").replace(/^Pague (\d+) MT para continuar a mostrar a sua loja\.$/, "Pay $1 MT to keep showing your shop.").replace(/^⚡ Oferta:/, "⚡ Offer:").replace(/^📷 Foto$/, "📷 Photo").replace(/^🎥 Vídeo$/, "🎥 Video").replace(/ \(antes (.+?) MT\)/, " (was $1 MT)");
  const acao = oferta ? (en ? "posted a flash offer ⚡" : "publicou uma oferta relâmpago ⚡")
    : n.tipo === "publicacao" && !extra ? (en ? "made a new post" : "fez uma publicação nova")
    : ((en ? TEXTOS_EN : TEXTOS)[n.tipo] || "");
  const aviso = {
    title: nome + " " + acao,
    body: extra ? (extra.length > 110 ? extra.slice(0, 107) + "…" : extra) : (en ? "Tap to see." : "Toque para ver."),
    icon: autor?.avatar_url || "/images/icone-192.png",
    // gostos na mesma publicação substituem-se uns aos outros (não enchem o telemóvel)
    tag: n.tipo + "-" + (n.post_id ?? n.video_id ?? n.live_id ?? n.autor_id),
    url,
    count: count ?? 1,
  };
  if (nativos?.length) (aviso as { badge?: number }).badge = await porLer(n.user_id);
  return json({ ok: true, ...(await enviarTudo(cfg, (subs ?? []) as Sub[], (nativos ?? []) as Nativo[], aviso)) });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const cfg = await carregar();

    if (req.method === "GET") return json({ chave: cfg.publica });

    if (req.method !== "POST") return json({ erro: "método" }, 405);
    if (req.headers.get("x-push-token") !== cfg.token) return json({ erro: "não autorizado" }, 401);

    const corpo = await req.json();
    if (corpo.notificacao) return await avisoAtividade(cfg, corpo.notificacao);
    const { mensagem } = corpo;
    const { data: m } = await sb.from("messages")
      .select("id, sender_id, receiver_id, content, media_type, file_url, deleted")
      .eq("id", mensagem).maybeSingle();
    if (!m || m.deleted) return json({ ok: true, ignorado: "sem mensagem" });

    const [{ data: subs }, { data: nativos }, { data: autor }, { count }] = await Promise.all([
      sb.from("push_subscricoes").select("id, endpoint, p256dh, auth").eq("user_id", m.receiver_id),
      sb.from("push_nativos").select("id, token, plataforma").eq("user_id", m.receiver_id),
      sb.from("perfis").select("full_name, avatar_url").eq("id", m.sender_id).maybeSingle(),
      sb.from("messages").select("id", { count: "exact", head: true })
        .eq("receiver_id", m.receiver_id).is("read_at", null).eq("deleted", false).eq("cleared_by_receiver", false),
    ]);
    if (!subs?.length && !nativos?.length) return json({ ok: true, enviados: 0 });
    const en = await idiomaDe(m.receiver_id);

    const aviso = {
      title: autor?.full_name || "Feira Comercial",
      body: resumo(m, en),
      icon: autor?.avatar_url || "/images/icone-192.png",
      tag: "msg-" + m.sender_id,
      url: "/mensagen.html?para=" + m.sender_id,
      count: count ?? 1,
      badge: nativos?.length ? await porLer(m.receiver_id) : 0,
    };

    return json({ ok: true, ...(await enviarTudo(cfg, (subs ?? []) as Sub[], (nativos ?? []) as Nativo[], aviso)) });
  } catch (e) {
    console.error(e);
    return json({ ok: false, erro: String(e) }, 500);
  }
});
