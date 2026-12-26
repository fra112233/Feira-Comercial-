// Feira Comercial — limpeza automática de conteúdo expirado.
//
// As publicações aparecem no feed durante 7 semanas, mas as suas fotos e vídeos
// ficam guardados para sempre no separador "Média" do perfil (histórico).
// Por isso esta função NÃO apaga publicações nem os ficheiros delas.
// Apaga apenas:
//   • stories com mais de 60 horas (visíveis 48 h);
//   • ficheiros do espaço "media" com mais de 60 h que nenhuma publicação
//     (de qualquer data), produto do catálogo nem story recente usa — stories expirados, publicações
//     apagadas pelo dono e envios falhados que ficaram perdidos.
//   • ficheiros de contas que já foram apagadas (em todos os espaços), exceto
//     fotos do chat que ainda aparecem em mensagens guardadas;
//   • vídeos da página Vídeos com mais de 60 h que nenhum vídeo publicado usa
//     (vídeos apagados e envios falhados).
//   • candidaturas a vagas e os seus CVs, 3 meses (90 dias) depois de a vaga terminar
//     (ou da candidatura, se a vaga não tiver data de fim), e CVs que já nenhuma
//     candidatura usa (candidatura retirada ou vaga apagada) com mais de 1 dia.
// Não toca em comprovativos de pagamento nem em ficheiros de contas existentes.
//
// ?simular=1 → mostra o que seria apagado, sem apagar nada.
// Corre no máximo uma vez por hora (chamadas a mais são ignoradas).
import { createClient } from "jsr:@supabase/supabase-js@2";

const HORAS_STORY = 60;      // stories: visíveis 48 h → apagados às 60 h
const DIAS_CV = 90;          // candidaturas e CVs: 3 meses depois de a vaga terminar
const BALDE = "media";

const json = (dados: unknown, estado = 200) =>
  new Response(JSON.stringify(dados), { status: estado, headers: { "Content-Type": "application/json" } });

function caminhoDe(url: unknown): string | null {
  const m = String(url ?? "").match(/\/object\/public\/media\/([^?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

Deno.serve(async (req: Request) => {
  const simular = new URL(req.url).searchParams.get("simular") === "1";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // no máximo uma limpeza real por hora
  if (!simular) {
    const { data: ult } = await sb.from("config").select("valor").eq("chave", "limpeza_ultima").maybeSingle();
    if (ult?.valor && Date.now() - Date.parse(ult.valor) < 55 * 60 * 1000) {
      return json({ ok: true, ignorado: "já correu há menos de 1 hora", ultima: ult.valor });
    }
  }

  const limiteStory = new Date(Date.now() - HORAS_STORY * 3600 * 1000).toISOString();

  // 1) ficheiros que ainda são usados (nunca apagar):
  //    todas as publicações (histórico de Média) + stories recentes
  const usar = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("posts").select("media,image_url").order("id").range(de, de + 999);
    if (error) return json({ ok: false, erro: error.message }, 500);
    for (const p of data ?? []) {
      for (const m of (Array.isArray(p.media) ? p.media : [])) { const c = caminhoDe(m?.url); if (c) usar.add(c); }
      const c = caminhoDe(p.image_url); if (c) usar.add(c);
    }
    if (!data || data.length < 1000) break;
  }
  // fotos do catálogo das lojas (Produtos): ficam mesmo que a publicação seja apagada
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("produtos").select("foto_url").order("id").range(de, de + 999);
    if (error) return json({ ok: false, erro: error.message }, 500);
    for (const p of data ?? []) { const c = caminhoDe(p.foto_url); if (c) usar.add(c); }
    if (!data || data.length < 1000) break;
  }
  const { data: storiesRecentes, error: e2 } = await sb.from("stories").select("media_url").gte("created_at", limiteStory);
  if (e2) return json({ ok: false, erro: e2.message }, 500);
  for (const s of storiesRecentes ?? []) { const c = caminhoDe(s.media_url); if (c) usar.add(c); }

  // 2) ficheiros antigos do espaço "media" que já ninguém usa
  const apagar: string[] = [];
  let bytes = 0;
  const { data: pastas, error: e3 } = await sb.storage.from(BALDE).list("", { limit: 1000 });
  if (e3) return json({ ok: false, erro: e3.message }, 500);
  for (const pasta of pastas ?? []) {
    if (pasta.id) continue;                       // é ficheiro solto na raiz, não pasta
    let offset = 0;
    for (;;) {
      const { data: fich, error } = await sb.storage.from(BALDE).list(pasta.name, { limit: 1000, offset });
      if (error) return json({ ok: false, erro: error.message }, 500);
      for (const f of fich ?? []) {
        if (!f.id) continue;
        const caminho = `${pasta.name}/${f.name}`;
        const criado = f.created_at ? Date.parse(f.created_at) : Date.now();
        if (criado < Date.parse(limiteStory) && !usar.has(caminho)) {
          apagar.push(caminho);
          bytes += Number(f.metadata?.size ?? 0);
        }
      }
      if (!fich || fich.length < 1000) break;
      offset += 1000;
    }
  }

  // 2b) outros espaços: ficheiros de contas apagadas + vídeos perdidos
  const contas = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("perfis").select("id").order("id").range(de, de + 999);
    if (error) return json({ ok: false, erro: error.message }, 500);
    for (const p of data ?? []) contas.add(p.id);
    if (!data || data.length < 1000) break;
  }
  const videosUsados = new Set<string>();
  {
    const { data, error } = await sb.from("videos").select("video_url");
    if (error) return json({ ok: false, erro: error.message }, 500);
    for (const v of data ?? []) { const m = String(v.video_url ?? "").match(/\/object\/public\/videos\/([^?#]+)/); if (m) videosUsados.add(decodeURIComponent(m[1])); }
  }
  const chatUsado = new Set<string>();
  {
    const { data, error } = await sb.from("messages").select("file_url").not("file_url", "is", null);
    if (error) return json({ ok: false, erro: error.message }, 500);
    for (const m of data ?? []) { const x = String(m.file_url ?? "").match(/\/chat-media\/([^?#]+)/); if (x) chatUsado.add(decodeURIComponent(x[1])); }
  }
  const outros: Record<string, string[]> = {};
  // "verificacoes": documentos e fotos da verificação de lojas de contas já apagadas
  for (const balde of ["videos", "avatars", "ads_media", "chat-media", "media", "verificacoes"]) {
    const { data: ps, error } = await sb.storage.from(balde).list("", { limit: 1000 });
    if (error) continue;
    for (const pasta of ps ?? []) {
      if (pasta.id) continue;
      const apagada = !contas.has(pasta.name) && /^[0-9a-f-]{36}$/.test(pasta.name);
      if (!apagada && balde !== "videos") continue;
      let offset = 0;
      for (;;) {
        const { data: fich, error: ef } = await sb.storage.from(balde).list(pasta.name, { limit: 1000, offset });
        if (ef) break;
        for (const f of fich ?? []) {
          if (!f.id) continue;
          const caminho = `${pasta.name}/${f.name}`;
          const criado = f.created_at ? Date.parse(f.created_at) : Date.now();
          const velho = criado < Date.parse(limiteStory);
          let sai = false;
          if (apagada) sai = balde === "chat-media" ? !chatUsado.has(caminho) : true;
          else if (balde === "videos") sai = velho && !videosUsados.has(caminho);
          if (balde === "media" && apagar.includes(caminho)) sai = false;   // já está na lista de cima
          if (sai) { (outros[balde] ??= []).push(caminho); bytes += Number(f.metadata?.size ?? 0); }
        }
        if (!fich || fich.length < 1000) break;
        offset += 1000;
      }
    }
  }
  // 2c) candidaturas expiradas e CVs que já ninguém usa (espaço privado "cvs")
  const { data: expiradas, error: e6 } = await sb.rpc("candidaturas_expiradas", { p_dias: DIAS_CV });
  if (e6) return json({ ok: false, erro: "candidaturas: " + e6.message }, 500);
  const candApagar: number[] = (expiradas ?? []).map((c: { id: number }) => c.id);
  const cvsEmUso = new Set<string>();
  {
    // aos bocados de 1000 (o servidor nunca devolve mais de 1000 linhas de uma vez):
    // se faltasse uma linha, um CV ainda em uso podia ser apagado
    const sair = new Set(candApagar);
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from("candidaturas").select("id, cv").not("cv", "is", null)
        .order("id").range(de, de + 999);
      if (error) return json({ ok: false, erro: error.message }, 500);
      for (const c of data ?? []) if (!sair.has(c.id)) cvsEmUso.add(c.cv);
      if (!data || data.length < 1000) break;
    }
  }
  const cvs: string[] = [];
  {
    const umDia = Date.now() - 24 * 3600 * 1000;
    const { data: ps } = await sb.storage.from("cvs").list("", { limit: 1000 });
    for (const pasta of ps ?? []) {
      if (pasta.id) continue;
      for (let offset = 0; ; offset += 1000) {
        const { data: fich, error } = await sb.storage.from("cvs").list(pasta.name, { limit: 1000, offset });
        if (error) break;
        for (const f of fich ?? []) {
          if (!f.id) continue;
          const caminho = `${pasta.name}/${f.name}`;
          const criado = f.created_at ? Date.parse(f.created_at) : Date.now();
          if (criado < umDia && !cvsEmUso.has(caminho)) { cvs.push(caminho); bytes += Number(f.metadata?.size ?? 0); }
        }
        if (!fich || fich.length < 1000) break;
      }
    }
  }
  if (cvs.length) outros["cvs"] = cvs;
  const nOutros = Object.values(outros).reduce((n, l) => n + l.length, 0);

  // 3) stories antigos
  const { count: nStories } = await sb.from("stories").select("id", { count: "exact", head: true }).lt("created_at", limiteStory);

  const resumo = {
    ok: true, simulacao: simular, limiteStories: limiteStory,
    ficheiros: apagar.length + nOutros, porEspaco: Object.fromEntries(Object.entries(outros).map(([k, v]) => [k, v.length])), mb: Math.round(bytes / 1048576 * 10) / 10,
    publicacoes: 0, stories: nStories ?? 0, candidaturas: candApagar.length,
  };
  if (simular) return json({ ...resumo, exemplos: apagar.slice(0, 10), outros: Object.fromEntries(Object.entries(outros).map(([k, v]) => [k, v.slice(0, 10)])) });

  // apagar ficheiros em blocos
  for (let i = 0; i < apagar.length; i += 100) {
    const { error } = await sb.storage.from(BALDE).remove(apagar.slice(i, i + 100));
    if (error) return json({ ...resumo, ok: false, erro: "ficheiros: " + error.message }, 500);
  }
  for (const [balde, lista] of Object.entries(outros)) {
    for (let i = 0; i < lista.length; i += 100) {
      const { error } = await sb.storage.from(balde).remove(lista.slice(i, i + 100));
      if (error) return json({ ...resumo, ok: false, erro: balde + ": " + error.message }, 500);
    }
  }
  for (let i = 0; i < candApagar.length; i += 200) {
    const { error } = await sb.from("candidaturas").delete().in("id", candApagar.slice(i, i + 200));
    if (error) return json({ ...resumo, ok: false, erro: "candidaturas: " + error.message }, 500);
  }
  const { error: e5 } = await sb.from("stories").delete().lt("created_at", limiteStory);
  if (e5) return json({ ...resumo, ok: false, erro: e5.message }, 500);

  await sb.from("config").upsert({ chave: "limpeza_ultima", valor: new Date().toISOString(), descricao: "Última limpeza automática de conteúdo expirado" });
  return json(resumo);
});
