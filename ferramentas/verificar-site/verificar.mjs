// Feira Comercial — verificação automática do site publicado (corre no GitHub Actions).
// Abre todas as páginas num telemóvel virtual, no modo site e no modo app (Android e iPhone),
// e regista: erros de JavaScript, pedidos falhados, e qualquer texto sobre pagamentos nas apps.
// Com FC_COM_SESSAO=1 também cria duas contas de teste (pessoa e empresa, pela função sessao-teste),
// revê as páginas com sessão, testa o "apagar conta" e apaga as contas no fim.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';

const SITE = process.env.FC_SITE || 'https://www.feira-comercial.com';
const PAGINAS = fs.readFileSync(new URL('./paginas.txt', import.meta.url), 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
// no modo app não pode aparecer nada que leve a pagar FORA da loja (M-Pesa, e-Mola, banco, preços do site).
// Falar da subscrição em si é permitido: desde a migração 095 ela vende-se dentro das apps (subscrever.html).
const PROIBIDO_APP = /(pague \d|pagar agora|pagar a mensalidade|\bMT\/m[eê]s|transfer[eê]ncia banc|NIB\b|dias gr[aá]tis|(pague|pagar|renov\S*) no (nosso )?site)/i;
// erros que não são do site (extensões, rede do GitHub, etc.)
const IGNORAR = /(font-size:0;color:transparent|favicon|ERR_ABORTED|net::ERR_BLOCKED_BY_CLIENT|challenges\.cloudflare|Failed to load resource: the server responded with a status of 401)/i;

const resultados = [];
const avisar = (nivel, titulo, txt) => {
  resultados.push({ nivel, titulo, txt });
  console.log(`[${nivel}] ${titulo}: ${txt}`);
};

const SB = 'https://bljnkwrhqnpawclybqrw.supabase.co';
const CHAVE_SESSAO = 'sb-bljnkwrhqnpawclybqrw-auth-token';
// texto técnico que nunca deve aparecer a um utilizador
const TECNICO = /(\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|PGRST\d|row-level security|schema cache|TypeError|SyntaxError|\bnull\b(?! ?\w))/;

async function tokenGitHub() {
  const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, t = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!u || !t) return null;
  const r = await fetch(u + '&audience=feira-comercial-teste', { headers: { Authorization: 'Bearer ' + t } });
  return (await r.json()).value;
}
async function sessaoTeste(acao) {
  const tok = await tokenGitHub();
  if (!tok) throw new Error('sem token do GitHub (falta "id-token: write")');
  const r = await fetch(SB + '/functions/v1/sessao-teste', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ acao }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error('sessao-teste ' + acao + ': ' + r.status + ' ' + (j.erro || ''));
  return j;
}

async function rever(ctx, modo, comSessao) {
  for (const pag of PAGINAS) {
    const p = await ctx.newPage();
    const erros = [], falhas = [];
    p.on('pageerror', e => erros.push(String(e.message || e)));
    p.on('console', m => { if (m.type() === 'error' && !IGNORAR.test(m.text())) erros.push(m.text()); });
    p.on('response', r => {
      const u = r.url();
      if (r.status() >= 400 && !IGNORAR.test(u) && !/\/auth\/v1\/user/.test(u)) falhas.push(r.status() + ' ' + u.replace(/[?#].*$/, '').slice(0, 140));
    });
    const q = (modo === 'site' || modo === 'en') ? '' : (pag.includes('?') ? '&' : '?') + 'fc_app=' + modo;
    let final = '';
    try {
      // 'networkidle' nunca chega (o chat em tempo real fica sempre ligado): espera o carregamento + 3,5 s
      await p.goto(SITE + '/' + pag + q, { waitUntil: 'load', timeout: 30000 });
      await p.waitForTimeout(3500);
      final = new URL(p.url()).pathname;
      if (modo === 'android' || modo === 'ios') {
        const visivel = await p.evaluate(() => document.body ? document.body.innerText : '');
        const m = visivel.match(new RegExp('[^\\n]{0,60}' + PROIBIDO_APP.source + '[^\\n]{0,60}', 'i'));
        if (m) avisar('warning', `app ${modo} ${pag}`, 'Texto sobre pagamentos visível na app: «' + m[0].trim() + '»');
      }
      if (modo === 'en') {
        // em inglês não pode sobrar português (fora o que os utilizadores escreveram: nomes, publicações, mensagens)
        await p.waitForTimeout(1500);
        const pt = await p.evaluate(() => {
          const PT = /[ãõçáéíóúâêôà]|\b(não|você|vocês|está|estão|são|também|então|aqui|hoje|ontem|amanhã|ainda|sem|para|com|uma|umas|dos|das|pelo|pela|empresa|empresas|publicaç|publicar|mensage|conta|entrar|guardar|apagar|partilh|seguir|segue|lojas?|carregar|definiç|ver mais|perfil|fotografia|palavra-passe|obrigad|ajuda|pesquisar|notificaç|comentár|gostos?|dias?|horas?|semana|meses|preço|grátis|início|sair|voltar|fechar|enviar|escolh|escrev|toque|carregue)\b/i;
          // nomes próprios e conteúdo dos utilizadores não se traduzem
          const LIVRE = /Teste Autom[aá]tico|^View profile of|Linha Fala Criança|Loja Bom pre/;
          const limpo = t => t.replace(/\S+@\S+|\S+\.(com|co\.mz|mz)\b\S*/g, '').replace(/\s+/g, ' ').trim();
          const fora = el => el.closest('[data-no-i18n],[translate="no"],script,style,noscript,textarea,input,select option');
          const vistos = new Set(), r = [];
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n; (n = w.nextNode());) {
            const t = n.textContent.replace(/\S+@\S+|\S+\.(com|co\.mz|mz)\b\S*/g, '').replace(/\s+/g, ' ').trim();
            if (t.length < 3 || !PT.test(t) || LIVRE.test(t) || vistos.has(t)) continue;
            const el = n.parentElement; if (!el || fora(el) || el.offsetParent === null) continue;
            vistos.add(t); r.push(t.slice(0, 90));
          }
          for (const el of document.querySelectorAll('[placeholder],[title],[aria-label]')) {
            if (fora(el) && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') continue;
            for (const a of ['placeholder', 'title', 'aria-label']) { const t = limpo(el.getAttribute(a) || ''); if (t && PT.test(t) && !LIVRE.test(t) && !vistos.has(t)) { vistos.add(t); r.push('[' + a + '] ' + t.slice(0, 80)); } }
          }
          return r.slice(0, 25);
        });
        if (pt.length) avisar('warning', `en${comSessao ? '+' + comSessao : ''} ${pag}`, 'Português na versão inglesa: ' + pt.map(x => '«' + x + '»').join(' · '));
      }
      if (comSessao) {
        await p.waitForTimeout(2500);      // com sessão há mais dados a chegar
        const ux = await p.evaluate((tecnicoSrc) => {
          const r = [];
          const txt = document.body ? document.body.innerText : '';
          const m = txt.match(new RegExp('[^\\n]{0,50}' + tecnicoSrc + '[^\\n]{0,50}'));
          if (m) r.push('Texto técnico visível: «' + m[0].trim() + '»');
          const carregar = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && /A carregar/i.test(e.textContent) && e.offsetParent !== null);
          if (carregar.length) r.push('Ainda «A carregar…» depois de 6 s: ' + carregar.slice(0, 3).map(e => (e.id || e.className || e.tagName)).join(', '));
          if (document.documentElement.scrollWidth > innerWidth + 2) r.push('A página é mais larga do que o ecrã (' + document.documentElement.scrollWidth + ' px > ' + innerWidth + ' px): obriga a deslizar para o lado');
          const partidas = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.offsetParent !== null && i.src && !/^data:,?$/.test(i.src));
          if (partidas.length) r.push(partidas.length + ' imagem(ns) que não abriram: ' + partidas.slice(0, 3).map(i => i.src.slice(0, 90)).join(' '));
          return r;
        }, TECNICO.source);
        for (const x of ux) avisar('warning', `${modo}+${comSessao} ${pag}`, x);
        const nome = `${comSessao}-${modo}-${pag.replace(/\W+/g, '-')}`;
        if (modo === 'site' || modo === 'en' || comSessao === 'empresa') await p.screenshot({ path: `capturas/${nome}.png`, fullPage: true }).catch(() => {});
      }
    } catch (e) { erros.push('A página não abriu: ' + e.message.split('\n')[0]); }
    const etiqueta = `${modo}${comSessao ? '+' + comSessao : ''} ${pag}${final && final !== '/' + pag.split('?')[0] ? ' → ' + final : ''}`;
    for (const e of [...new Set(erros)]) avisar('error', etiqueta, e);
    for (const f of [...new Set(falhas)]) avisar('warning', etiqueta, 'Pedido falhado: ' + f);
    await p.close();
  }
}

fs.mkdirSync('capturas', { recursive: true });
const browser = await chromium.launch();
const novoCtx = (modo, sessao) => browser.newContext({ ...devices['Pixel 7'], locale: modo === 'en' ? 'en-GB' : 'pt-PT',
  userAgent: devices['Pixel 7'].userAgent + (modo === 'ios' ? ' FeiraComercialApp/ios' : '') }).then(async ctx => {
  if (modo === 'en') await ctx.addInitScript(() => { try { localStorage.setItem('fc_lang', 'en'); } catch (e) {} });
  if (sessao) await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [CHAVE_SESSAO, JSON.stringify(sessao)]);
  return ctx;
});
// os três grupos (sem sessão, pessoa, empresa) correm ao mesmo tempo, para caber no tempo do GitHub
const grupo = async (quem, modos, sessao) => {
  for (const modo of modos) {
    const ctx = await novoCtx(modo, sessao);
    try { await rever(ctx, modo, quem); } finally { await ctx.close(); }
  }
};
let contas = null;
if (process.env.FC_COM_SESSAO) {
  try { contas = (await sessaoTeste('entrar')).contas; } catch (e) { avisar('error', 'contas de teste', e.message); }
}
const grupos = [grupo('', ['site', 'android', 'ios', 'en'], null)];
if (contas) grupos.push(grupo('pessoa', ['site', 'android', 'en'], contas.pessoa.sessao), grupo('empresa', ['site', 'android', 'ios', 'en'], contas.empresa.sessao));
await Promise.allSettled(grupos);
if (contas) {
  try {
    // apagar a conta (obrigatório nas lojas): testa o caminho real, com a palavra-passe
    const s = contas.pessoa.sessao;
    const r = await fetch(SB + '/functions/v1/apagar-conta', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token, apikey: 'sb_publishable_qvUvtBjpAKtMevafHRJe8g_W-aUkOb0' },
      body: JSON.stringify({ confirmar: 'APAGAR', senha: contas.pessoa.senha }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) avisar('error', 'apagar conta', 'O botão "Apagar a minha conta" não funcionou: ' + r.status + ' ' + JSON.stringify(j).slice(0, 200));
    else console.log('Apagar conta: funciona.');
  } finally {
    try { const j = await sessaoTeste('apagar'); console.log('Contas de teste removidas:', JSON.stringify(j.r)); }
    catch (e) { avisar('error', 'contas de teste', 'Não foi possível apagar as contas de teste: ' + e.message); }
  }
}
await browser.close();
const gruposAv = new Map();
for (const r of resultados) {
  const k = r.nivel + '|' + r.txt.replace(/\d{3,}/g, '#').slice(0, 300);
  if (!gruposAv.has(k)) gruposAv.set(k, { ...r, onde: [] });
  gruposAv.get(k).onde.push(r.titulo);
}
for (const g of gruposAv.values()) {
  const onde = [...new Set(g.onde)];
  console.log(`::${g.nivel} title=${onde.length} sítio(s)::${(g.txt + ' — em: ' + onde.join(' | ')).replace(/\n/g, ' ').slice(0, 3500)}`);
}
const nErros = resultados.filter(r => r.nivel === 'error').length, nAvisos = resultados.length - nErros;
console.log(`::notice title=Resumo::${PAGINAS.length} páginas × 4 modos (site, Android, iPhone, inglês)${contas ? ' × (sem sessão, pessoa, empresa)' : ''} — ${nErros} erros, ${nAvisos} avisos`);
fs.writeFileSync('resultado.json', JSON.stringify(resultados, null, 1));
// com erros ou avisos, a verificação "falha": o GitHub envia um e-mail ao dono do repositório
if (resultados.length) process.exit(1);
