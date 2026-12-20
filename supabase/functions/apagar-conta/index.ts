// Feira Comercial — apagar a minha conta (definitivo).
//
// POST {confirmar: "APAGAR", senha: "..."} com a sessão do utilizador (Authorization: Bearer <token>).
// Por segurança confirma a palavra-passe aqui no servidor (uma sessão roubada não chega; máx. 5 erros por hora),
// e não apaga contas da equipa.
// Apaga as fotos/vídeos da pessoa e depois a conta; a base de dados apaga o resto em
// cadeia (publicações, mensagens, gostos…). Os pagamentos ficam (migração 026).
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
// todos os espaços com ficheiros da pessoa (cada ficheiro fica em <id da conta>/...).
// "cvs" (CVs das candidaturas) e "verificacoes" (documento e foto da loja) também saem logo:
// a página apagar-conta.html promete que são apagados. Só os comprovativos de pagamento ficam (lei fiscal).
const BALDES = ["avatars", "media", "ads_media", "videos", "chat-media", "cvs", "verificacoes"];

// confirma a palavra-passe na base de dados (migração 092). Antes fazia-se um início de sessão aqui,
// mas o captcha (Turnstile) recusa inícios de sessão sem captcha e ninguém conseguia apagar a conta.
async function senhaCerta(uid: string, senha: string): Promise<string> {
  if (!uid || !senha) return "errada";
  const { data, error } = await sb.rpc("senha_certa", { p_uid: uid, p_senha: senha });
  if (error) { console.error("senha_certa", error.message); throw error; }
  return String(data);
}

async function apagarPasta(balde: string, uid: string) {
  for (let i = 0; i < 50; i++) {
    const { data, error } = await sb.storage.from(balde).list(uid, { limit: 1000 });
    if (error || !data || !data.length) return;
    const caminhos = data.filter((f) => f.name).map((f) => uid + "/" + f.name);
    if (!caminhos.length) return;
    await sb.storage.from(balde).remove(caminhos);
    if (data.length < 1000) return;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user }, error } = await sb.auth.getUser(jwt);
    if (error || !user) return json({ erro: "Sessão inválida. Entre outra vez." }, 401);

    const corpo = await req.json().catch(() => ({}));
    if (corpo.confirmar !== "APAGAR") return json({ erro: "Falta a confirmação." }, 400);

    const senha = await senhaCerta(user.id, String(corpo.senha || ""));
    if (senha === "bloqueado") return json({ erro: "Muitas tentativas com a palavra-passe errada. Espere uma hora e tente outra vez." }, 429);
    if (senha !== "ok") return json({ erro: "A palavra-passe não está certa." }, 403);

    // sem a migração 026 os pagamentos seriam apagados em cadeia: não avançar
    const { error: e026 } = await sb.from("pagamentos").select("empresa_nome").limit(0);
    if (e026) return json({ erro: "Esta opção ainda não está disponível. Fale com a equipa." }, 503);

    const { data: perfil } = await sb.from("perfis").select("role").eq("id", user.id).maybeSingle();
    if (perfil && (perfil.role === "admin" || perfil.role === "equipa")) {
      return json({ erro: "Contas da equipa não podem ser apagadas aqui." }, 403);
    }

    for (const b of BALDES) { try { await apagarPasta(b, user.id); } catch (e) { console.warn("pasta", b, String(e)); } }
    const { error: e2 } = await sb.auth.admin.deleteUser(user.id);
    if (e2) throw e2;
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ erro: "Não foi possível apagar a conta. Tente outra vez mais tarde." }, 500);
  }
});
