// Feira Comercial — lembretes da mensalidade por e-mail (fora da app).
//
// Chamada todos os dias às 07:23 de Maputo (tarefa "lembrete-mensalidade-email").
// Pede à base de dados as empresas a lembrar (5 dias, 1 dia, 0 dias antes, ou 3 dias depois de terminar),
// envia o e-mail com o link pessoal de pagamento e marca o envio para nunca repetir.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY      chave da conta Resend (sem ela, não envia nada)
//   LEMBRETE_REMETENTE  opcional; por omissão "Feira Comercial <lembretes@feira-comercial.com>"
//                       (o domínio tem de estar verificado no Resend)
//
// A resposta só tem contagens: nunca devolve e-mails nem links (a função pode ser chamada com a chave pública).
import { createClient } from "jsr:@supabase/supabase-js@2";

const REMETENTE = Deno.env.get("LEMBRETE_REMETENTE") ?? "Feira Comercial <lembretes@feira-comercial.com>";
const RESPONDER_PARA = "suporte@feira-comercial.com";

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Lembrete = { empresa_id: string; email: string; idioma: string; marca: string; assunto: string; texto: string; link: string };

function html(l: Lembrete): string {
  const en = l.idioma === "en";
  // o texto já traz o link; no HTML o link vira um botão
  const corpo = esc(l.texto).replace(esc(l.link), "").replace(/👉[^\n]*\n?/, "").replace(/\n/g, "<br>");
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
  <div style="background:#0b0b0c;border-radius:16px 16px 0 0;padding:18px 22px;color:#f3c64e;font-weight:800;font-size:18px">Feira Comercial</div>
  <div style="background:#ffffff;border-radius:0 0 16px 16px;padding:22px;line-height:1.55;font-size:15px">
    <p style="margin:0 0 18px">${corpo}</p>
    <p style="margin:22px 0;text-align:center">
      <a href="${esc(l.link)}" style="display:inline-block;background:#f3c64e;color:#111;font-weight:800;text-decoration:none;padding:14px 22px;border-radius:12px">
        ${en ? "Open my payment page" : "Abrir a minha página de pagamento"}</a></p>
    <p style="margin:0;color:#71717a;font-size:12.5px">${en
      ? "This link is personal and valid for 10 days. You don't need a password."
      : "Este link é pessoal e vale 10 dias. Não precisa de palavra-passe."}</p>
  </div>
  <p style="color:#a1a1aa;font-size:11.5px;text-align:center;margin-top:14px">${en
    ? "Feira Comercial is managed by BITWEB, SU, LDA · NUIT 402324023 · Maputo, Mozambique"
    : "A Feira Comercial é gerida pela BITWEB, SU, LDA · NUIT 402324023 · Maputo, Moçambique"}</p>
</div></body></html>`;
}

async function enviar(chave: string, l: Lembrete, para: string) {
  return await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: REMETENTE, to: [para], reply_to: RESPONDER_PARA, subject: l.assunto, text: l.texto, html: html(l) }),
  });
}

Deno.serve(async (req: Request) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const chave = Deno.env.get("RESEND_API_KEY");

  // TESTE: {"teste": true} → envia um exemplo SÓ para o e-mail do suporte (nunca para empresas) e não marca nada
  const corpo = await req.json().catch(() => ({}));
  if (corpo && corpo.teste === true) {
    if (!chave) return json({ teste: false, motivo: "Falta o segredo RESEND_API_KEY." });
    const exemplo: Lembrete = {
      empresa_id: "", email: RESPONDER_PARA, idioma: "pt", marca: "",
      assunto: "[TESTE] A sua mensalidade da Feira Comercial termina em 5 dias",
      texto: "Olá Loja de Exemplo! 👋\n\nA sua mensalidade da Feira Comercial termina a 17/12/2026. Para continuar a publicar, fazer anúncios e Lives, pague 100 MT por transferência bancária.\n\n👉 A sua página de pagamento (não precisa de palavra-passe): https://www.feira-comercial.com/pagar.html?c=exemplo\n\nSe já pagou, responda a esta mensagem e confirmamos. Obrigado! 💛\nEquipa Feira Comercial",
      link: "https://www.feira-comercial.com/pagar.html?c=exemplo",
    };
    const r = await enviar(chave, exemplo, RESPONDER_PARA);
    return json({ teste: r.ok, estado: r.status, resposta: r.ok ? "enviado para " + RESPONDER_PARA : (await r.text()).slice(0, 300) });
  }

  const { data, error } = await sb.rpc("lembretes_email_pendentes");
  if (error) return json({ erro: "Não foi possível ler os lembretes." }, 500);
  const lista = (data ?? []) as Lembrete[];
  if (!chave) return json({ enviados: 0, por_enviar: lista.length, motivo: "Falta o segredo RESEND_API_KEY." });

  let enviados = 0, falhas = 0;
  for (const l of lista) {
    try {
      const r = await enviar(chave, l, l.email);
      if (!r.ok) { falhas++; console.warn("resend", r.status, await r.text()); continue; }
      await sb.from("marcos").insert({ user_id: l.empresa_id, tipo: l.marca });
      enviados++;
    } catch (e) {
      falhas++; console.warn("envio", String(e));
    }
  }
  return json({ enviados, falhas });
});
