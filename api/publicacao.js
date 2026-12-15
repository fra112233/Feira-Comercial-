// Feira Comercial — link de uma publicação de loja: www.feira-comercial.com/p/<id>
// O WhatsApp, o Facebook e o Telegram não correm JavaScript: leem só as etiquetas "og:" desta página.
// Mostra a foto da publicação, o texto e o nome da loja; quem abre é levado para a montra da loja,
// com a publicação no topo (quem tem conta vai para a publicação no feed). Só publicações de lojas públicas.
const SUPABASE_URL = 'https://bljnkwrhqnpawclybqrw.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_qvUvtBjpAKtMevafHRJe8g_W-aUkOb0';
const SITE = 'https://www.feira-comercial.com';
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mt = n => Math.round(Number(n)).toLocaleString('pt-PT') + ' MT';

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  const valido = /^\d{1,12}$/.test(id);
  let p = null;
  if (valido) {
    try {
      const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/publicacao_publica', {
        method: 'POST',
        headers: { apikey: CHAVE_PUBLICA, Authorization: 'Bearer ' + CHAVE_PUBLICA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid: Number(id) }),
      });
      if (r.ok) p = await r.json();
    } catch (e) {}
  }
  const loja = p && p.empresa ? p.empresa : null;
  const destino = loja ? SITE + '/loja.html?id=' + loja.id + '&post=' + id : SITE + '/lojas.html';
  const nome = (loja && loja.nome) || 'Feira Comercial';
  const of = p && p.oferta && p.oferta.preco != null ? '⚡ ' + mt(p.oferta.preco) + (p.oferta.antes ? ' (antes ' + mt(p.oferta.antes) + ')' : '') + ' — ' : '';
  const texto = p && p.texto ? String(p.texto).replace(/\s+/g, ' ').trim() : '';
  const titulo = p ? (nome === 'Feira Comercial' ? nome : nome + ' | Feira Comercial').replace(' | Feira Comercial', (of ? ' · Oferta' : '') + ' | Feira Comercial') : 'Feira Comercial';
  const descricao = p
    ? (of + (texto ? (texto.length > 160 ? texto.slice(0, 157) + '…' : texto) : 'Veja esta publicação na Feira Comercial.'))
    : 'A rede social de pessoas e empresas de Moçambique.';
  const foto = p && (p.media || []).find(m => m.tipo !== 'video' && /^https:\/\//.test(m.url || ''));
  const imagem = foto ? foto.url : (loja && /^https:\/\//.test(loja.logo || '') ? loja.logo : SITE + '/images/partilha.png');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
  res.status(p || !valido ? 200 : 404).send(`<!doctype html><html lang="pt"><head><meta charset="utf-8">
<title>${esc(titulo)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(descricao)}">
<link rel="canonical" href="${esc(destino)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Feira Comercial">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:image" content="${esc(imagem)}">
<meta property="og:url" content="${esc(SITE + '/p/' + (valido ? id : ''))}">
<meta property="og:locale" content="pt_PT">
<meta name="twitter:card" content="${foto ? 'summary_large_image' : 'summary'}">
<meta http-equiv="refresh" content="0;url=${esc(destino)}">
<style>body{background:#0b0b0d;color:#f4f4f5;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}a{color:#f3c64e}</style>
</head><body><p>A abrir <a href="${esc(destino)}">${esc(nome)}</a>…</p>
<script>location.replace(${JSON.stringify(destino)});</script></body></html>`);
};
