// Feira Comercial — contas de teste para a verificação automática do site (GitHub Actions).
//
// Só aceita pedidos que tragam um token OIDC do GitHub Actions emitido para ESTE repositório
// (fra112233/Feira-Comercial-), na branch main. Não há segredo nenhum guardado: o GitHub assina
// o token e aqui confirma-se a assinatura com as chaves públicas do GitHub.
//
// POST {acao: "entrar"}  → cria (se faltar) duas contas de teste — uma pessoa e uma empresa —
//                          e devolve uma sessão de cada uma, mais uma palavra-passe nova da pessoa
//                          (para testar o "apagar conta", que pede a palavra-passe).
// POST {acao: "apagar"}  → apaga as duas contas de teste e tudo o que fizeram.
// Só mexe nestes dois e-mails fixos; nunca noutra conta.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const JWKS = createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));
const REPO = "fra112233/feira-comercial-";

const CONTAS = {
  pessoa: { email: "teste-pessoa@feira-comercial.com", meta: { full_name: "Teste Automático", type: "singular", gender: "masculino", city: "Maputo", province: "Maputo Cidade" } },
  empresa: {
    email: "teste-empresa@feira-comercial.com",
    meta: { full_name: "Loja de Teste Automático", type: "empresa", sector: "Comércio", city: "Maputo", province: "Maputo Cidade", phone: "+258840000001", whatsapp: "+258840000001", morada: "Av. de Teste, Maputo", bio: "Conta usada só pela verificação automática do site." },
  },
};

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

async function procurar(email: string) {
  for (let pag = 1; pag <= 20; pag++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pag, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => (x.email || "").toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

function senhaNova() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return "Tt9-" + btoa(String.fromCharCode(...b)).replace(/[^A-Za-z0-9]/g, "x");
}

async function sessao(email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const anon = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const v = await anon.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (v.error || !v.data.session) throw v.error || new Error("sem sessão");
  return v.data.session;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  // 1) quem pede tem de ser o GitHub Actions deste repositório, na branch main
  try {
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { payload } = await jwtVerify(tok, JWKS, { issuer: "https://token.actions.githubusercontent.com", audience: "feira-comercial-teste" });
    if (String(payload.repository || "").toLowerCase() !== REPO || payload.ref !== "refs/heads/main") return json({ erro: "repositório" }, 403);
  } catch (_) {
    return json({ erro: "não autorizado" }, 401);
  }

  const { acao } = await req.json().catch(() => ({}));
  try {
    if (acao === "apagar") {
      const r: Record<string, string> = {};
      for (const [k, c] of Object.entries(CONTAS)) {
        const u = await procurar(c.email);
        if (!u) { r[k] = "não existia"; continue; }
        const { error } = await admin.auth.admin.deleteUser(u.id);
        r[k] = error ? "erro: " + error.message : "apagada";
      }
      return json({ ok: true, r });
    }
    if (acao === "entrar") {
      const out: Record<string, unknown> = {};
      for (const [k, c] of Object.entries(CONTAS)) {
        let u = await procurar(c.email);
        const senha = senhaNova();
        if (!u) {
          const { data, error } = await admin.auth.admin.createUser({ email: c.email, password: senha, email_confirm: true, user_metadata: { ...c.meta, idade_minima_confirmada: 16 } });
          if (error) throw error;
          u = data.user;
        } else {
          await admin.auth.admin.updateUserById(u.id, { password: senha });
        }
        out[k] = { id: u!.id, email: c.email, senha, sessao: await sessao(c.email) };
      }
      return json({ ok: true, contas: out });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: String((e as Error).message || e) }, 500);
  }
});
