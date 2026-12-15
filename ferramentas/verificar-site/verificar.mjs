// Feira Comercial — verificação automática do site publicado (corre no GitHub Actions).
// Abre todas as páginas num telemóvel virtual, no modo site e no modo app (Android e iPhone),
// e regista: erros de JavaScript, pedidos falhados, e qualquer texto sobre pagamentos nas apps.
// Com FC_EMAIL/FC_SENHA (conta de teste) também entra na conta e revê as páginas com sessão.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';

const SITE = process.env.FC_SITE || 'https://www.feira-comercial.com';
const PAGINAS = fs.readFileSync(new URL('./paginas.txt', import.meta.url), 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
// no modo app não pode aparecer nada que leve a pagar fora da loja
const PROIBIDO_APP = /(pague \d|pagar agora|pagar a mensalidade|mensalidade|\bMT\/m[eê]s|transfer[eê]ncia banc|NIB\b|dias gr[aá]tis)/i;
// erros que não são do site (extensões, rede do GitHub, etc.)
const IGNORAR = /(font-size:0;color:transparent|favicon|ERR_ABORTED|net::ERR_BLOCKED_BY_CLIENT|challenges\.cloudflare|Failed to load resource: the server responded with a status of 401)/i;

const resultados = [];
const avisar = (nivel, titulo, txt) => {
  resultados.push({ nivel, titulo, txt });
  console.log(`[${nivel}] ${titulo}: ${txt}`);
};

async function entrar(ctx) {
  if (!process.env.FC_EMAIL) return false;
  const p = await ctx.newPage();
  await p.goto(SITE + '/Portal.html', { waitUntil: 'load', timeout: 30000 }).catch(() => {});
  try {
    await p.fill('#email', process.env.FC_EMAIL);
    await p.fill('#senha', process.env.FC_SENHA);
    await Promise.all([p.waitForURL(/index\.html|\/$/, { timeout: 30000 }), p.click('button[type=submit], #btnEntrar')]);
    await p.close();
    return true;
  } catch (e) { avisar('warning', 'entrar', 'Não foi possível entrar com a conta de teste: ' + e.message); await p.close(); return false; }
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
    const q = modo === 'site' ? '' : (pag.includes('?') ? '&' : '?') + 'fc_app=' + modo;
    let final = '';
    try {
      // 'networkidle' nunca chega (o chat em tempo real fica sempre ligado): espera o carregamento + 3,5 s
      await p.goto(SITE + '/' + pag + q, { waitUntil: 'load', timeout: 30000 });
      await p.waitForTimeout(3500);
      final = new URL(p.url()).pathname;
      if (modo !== 'site') {
        const visivel = await p.evaluate(() => document.body ? document.body.innerText : '');
        const m = visivel.match(/[^\n]{0,60}(pague \d|pagar agora|pagar a mensalidade|mensalidade|\bMT\/m[eê]s|transfer[eê]ncia banc|NIB\b|dias gr[aá]tis)[^\n]{0,60}/i);
        if (m && PROIBIDO_APP.test(m[0])) avisar('warning', `app ${modo} ${pag}`, 'Texto sobre pagamentos visível na app: «' + m[0].trim() + '»');
      }
      if (comSessao && modo === 'site' && /^\/(index|perfil|mensagen|produtos|videos)\.html$/.test('/' + pag)) {
        await p.screenshot({ path: `capturas/${pag.replace(/\W+/g, '-')}.png` });
      }
    } catch (e) { erros.push('A página não abriu: ' + e.message.split('\n')[0]); }
    const etiqueta = `${modo}${comSessao ? '+sessão' : ''} ${pag}${final && final !== '/' + pag.split('?')[0] ? ' → ' + final : ''}`;
    for (const e of [...new Set(erros)]) avisar('error', etiqueta, e);
    for (const f of [...new Set(falhas)]) avisar('warning', etiqueta, 'Pedido falhado: ' + f);
    await p.close();
  }
}

fs.mkdirSync('capturas', { recursive: true });
const browser = await chromium.launch();
for (const comSessao of [false, true]) {
  for (const modo of ['site', 'android', 'ios']) {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-PT',
      userAgent: devices['Pixel 7'].userAgent + (modo === 'ios' ? ' FeiraComercialApp/ios' : '') });
    if (comSessao && !(await entrar(ctx))) { await ctx.close(); break; }
    await rever(ctx, modo, comSessao);
    await ctx.close();
  }
}
await browser.close();
const grupos = new Map();
for (const r of resultados) {
  const k = r.nivel + '|' + r.txt.replace(/\d{3,}/g, '#').slice(0, 300);
  if (!grupos.has(k)) grupos.set(k, { ...r, onde: [] });
  grupos.get(k).onde.push(r.titulo);
}
for (const g of grupos.values()) {
  const onde = [...new Set(g.onde)];
  console.log(`::${g.nivel} title=${onde.length} sítio(s)::${(g.txt + ' — em: ' + onde.join(' | ')).replace(/\n/g, ' ').slice(0, 3500)}`);
}
const nErros = resultados.filter(r => r.nivel === 'error').length, nAvisos = resultados.length - nErros;
console.log(`::notice title=Resumo::${PAGINAS.length} páginas × 3 modos — ${nErros} erros, ${nAvisos} avisos`);
fs.writeFileSync('resultado.json', JSON.stringify(resultados, null, 1));
// com erros ou avisos, a verificação "falha": o GitHub envia um e-mail ao dono do repositório
if (resultados.length) process.exit(1);
