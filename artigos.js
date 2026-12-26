/* ============================================================
   Feira Comercial — artigos.js
   Um nome e um preço em cada foto/vídeo da mesma publicação.
   • Ao publicar: com 2 ou mais fotos/vídeos, botão "Pôr preços" (opcional, fechado de início) com campos por foto e a opção "Guardar também no catálogo".
   • No feed não se vê nada: o preço só aparece, pequeno, no canto inferior da foto aberta.
   • Na foto aberta: "Perguntar" (a mensagem já leva o artigo) ou, para o dono, "Marcar vendido".
   Os dados ficam em posts.media: [{ url, type, nome?, preco?, vendido? }] (migração 096).
   ============================================================ */
(function () {
  if (window.FCArtigos) return;
  const T = s => (window.FC && FC.t) ? FC.t(s) : s;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mt = v => String(Math.round(Number(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' MT';
  const sb = () => window.supabaseClient || (window.FC && FC.sb) || null;

  const css = document.createElement('style');
  css.textContent =
    '#artigos-campos:not(:empty){margin-top:10px}' +
    '#artigos-campos .abrir{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:999px;border:1px solid var(--border);background:none;color:var(--text-secondary);font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
    '#art-lista{margin-top:10px}#art-lista[hidden]{display:none}' +
    '#artigos-campos .aj{font-size:12.5px;color:var(--text-secondary);margin:0 0 8px}' +
    '#artigos-campos .art{display:flex;gap:8px;align-items:flex-end;margin-bottom:8px}' +
    '#artigos-campos .art img,#artigos-campos .art video{width:54px;height:54px;border-radius:9px;object-fit:cover;flex:none;background:#000}' +
    '#artigos-campos .n{flex:1;min-width:0}#artigos-campos .p{flex:0 0 104px}' +
    '#artigos-campos label.r{display:block;font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:4px}' +
    '#artigos-campos .n input,#artigos-campos .p input{width:100%;box-sizing:border-box;padding:9px 10px;border-radius:9px;border:1px solid var(--border);background:var(--bg-body);color:var(--text-main);font:inherit;font-size:16px}' +
    '#artigos-campos .cat{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;color:var(--text-main);padding:8px 0 2px;cursor:pointer}' +
    '#artigos-campos .cat[hidden]{display:none}#artigos-campos .cat input{width:20px;height:20px;flex:none;margin:0;accent-color:#1877f2}' +
    '#artigos-campos .cat small{display:block;font-size:12.5px;color:var(--text-secondary);margin-top:2px}' +
    '.lb-preco{position:fixed;z-index:3001;max-width:min(75vw,460px);box-sizing:border-box;line-height:1.3;overflow-wrap:anywhere;background:rgba(0,0,0,.62);color:#fff;font-size:14px;font-weight:600;padding:6px 11px;border-radius:8px;pointer-events:none}' +
    '.lb-preco[hidden],.lb-barra .lb-art[hidden]{display:none}' +
    '@media(max-width:600px){.lb-barra.com-artigo button:not(.lb-art){font-size:0;gap:0;padding:10px 16px}.lb-barra.com-artigo button:not(.lb-art) i,.lb-barra.com-artigo button:not(.lb-art) svg{font-size:16px}}';
  document.head.appendChild(css);

  const tem = m => !!(m && ((typeof m.nome === 'string' && m.nome.trim()) || Number(m.preco) > 0));
  // "Camisa · 800 MT", "800 MT" ou "Camisa · Preço sob consulta"
  function texto(m) {
    if (!tem(m)) return '';
    return [(m.nome || '').trim(), Number(m.preco) > 0 ? mt(m.preco) : T('Preço sob consulta')].filter(Boolean).join(' · ');
  }
  // o que se copia de uma foto para outra lista (o visualizador, o histórico do perfil…)
  function dados(m) {
    const d = {};
    if (tem(m)) { if (m.nome) d.nome = String(m.nome); if (Number(m.preco) > 0) d.preco = Number(m.preco); if (m.vendido === true) d.vendido = true; }
    return d;
  }

  // ---------- AO PUBLICAR ----------
  const MIN_FICHEIROS = 2;   // "Pôr preços" só aparece com vários artigos na mesma publicação
  let urls = [];
  function limpar() {
    urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} }); urls = [];
    const c = document.getElementById('artigos-campos'); if (c) c.innerHTML = '';
  }
  function campos(ficheiros) {
    limpar();
    const c = document.getElementById('artigos-campos'); if (!c || ficheiros.length < MIN_FICHEIROS) return;   // com uma só foto não aparece
    // fechado de início: nem todas as empresas vendem artigos (serviços, vagas, avisos…)
    c.innerHTML = '<button type="button" class="abrir" id="art-abrir" aria-expanded="false" aria-controls="art-lista"><i class="fas fa-tag"></i> <span>' + esc(T('Pôr preços (opcional)')) + '</span></button>' +
      '<div id="art-lista" hidden><p class="aj">' + esc(T('Preencha só o que quiser. O preço aparece quando o cliente abre a foto.')) + '</p>' +
      ficheiros.map((f, i) => {
        const u = URL.createObjectURL(f); urls.push(u);
        return '<div class="art">' + (f.type.startsWith('video/') ? '<video src="' + u + '#t=0.1" muted playsinline preload="metadata"></video>' : '<img src="' + u + '" alt="">') +
          '<div class="n"><label class="r" for="art-n' + i + '">' + esc(T('Nome do artigo')) + '</label><input id="art-n' + i + '" maxlength="80" autocomplete="off"></div>' +
          '<div class="p"><label class="r" for="art-p' + i + '">' + esc(T('Preço (MT)')) + '</label><input id="art-p' + i + '" type="number" inputmode="numeric" min="1" step="1"></div></div>';
      }).join('') +
      '<label class="cat" id="art-cat" hidden><input type="checkbox" id="art-catalogo" checked><span>' + esc(T('Guardar também no catálogo')) +
      '<small>' + esc(T('As fotos com nome ficam nos Produtos da sua loja.')) + '</small></span></label></div>';
    document.getElementById('art-abrir').onclick = () => {
      const l = document.getElementById('art-lista'), b = document.getElementById('art-abrir');
      l.hidden = !l.hidden; b.setAttribute('aria-expanded', String(!l.hidden));
      b.querySelector('span').textContent = T(l.hidden ? 'Pôr preços (opcional)' : 'Publicar sem preços');
    };
    c.oninput = () => {
      document.getElementById('art-cat').hidden = !ficheiros.some((f, i) => !f.type.startsWith('video/') && document.getElementById('art-n' + i).value.trim());
    };
  }
  // devolve { lista: [{nome,preco}…], catalogo } ou { erro }
  function ler(n) {
    const lista = [], cx = document.getElementById('art-lista');
    if (!cx || cx.hidden) return { lista, catalogo: false };   // sem preços: publica como sempre
    for (let i = 0; i < n; i++) {
      const en = document.getElementById('art-n' + i), ep = document.getElementById('art-p' + i), d = {};
      if (en && ep) {
        const nome = en.value.trim(), p = ep.value.trim(), preco = Number(p);
        if ((ep.validity && ep.validity.badInput) || (p && !(preco >= 1 && preco <= 1e9))) { ep.focus(); return { erro: true }; }
        if (nome) d.nome = nome.slice(0, 80);
        if (p) d.preco = Math.round(preco);
      }
      lista.push(d);
    }
    const cat = document.getElementById('art-catalogo');
    return { lista, catalogo: !!(cat && cat.checked && lista.some(d => d.nome)) };
  }
  // cria os produtos (só fotos com nome); não repete um artigo igual que já lá esteja
  async function guardarNoCatalogo(userId, media) {
    const novos = media.filter(m => m.type !== 'video' && m.nome).map(m => ({ user_id: userId, nome: m.nome, preco: m.preco || null, foto_url: m.url }));
    if (!novos.length) return;
    const { data, error: e1 } = await sb().from('produtos').select('nome, foto_url').eq('user_id', userId);
    if (e1) throw e1;
    const ja = new Set((data || []).map(p => p.nome + '|' + p.foto_url));
    const criar = novos.filter(p => !ja.has(p.nome + '|' + p.foto_url));
    if (!criar.length) return;
    const { error } = await sb().from('produtos').insert(criar);
    if (error) throw error;
  }

  // ---------- NA FOTO ABERTA ----------
  let atual = null;   // { caixa, el, m, meu, perguntar, vendido }
  function peca(caixa) {
    let t = caixa.querySelector('.lb-preco');
    if (!t) { t = document.createElement('span'); t.className = 'lb-preco'; t.setAttribute('data-no-i18n', ''); caixa.appendChild(t); }
    const barra = caixa.querySelector('.lb-barra');
    let b = barra.querySelector('.lb-art');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'lb-art'; b.setAttribute('data-no-i18n', ''); barra.appendChild(b);
      b.onclick = () => { if (atual) (atual.meu ? atual.vendido : atual.perguntar)(atual.m); };
      barra.querySelectorAll('button:not(.lb-art)').forEach(x => x.setAttribute('aria-label', x.textContent.trim()));
    }
    return { t, b, barra };
  }
  function mostrar(o) {
    const { t, b, barra } = peca(o.caixa), ha = tem(o.m);
    atual = ha ? o : null;
    t.hidden = !ha; b.hidden = !ha || (!o.meu && (o.m.vendido === true || !o.perguntar)) || (o.meu && !o.vendido);
    barra.classList.toggle('com-artigo', !b.hidden);
    if (!ha) return;
    t.textContent = ((o.m.vendido === true ? T('Vendido') + ' · ' : '') + texto(o.m)).replace(/(\d) (?=\d|MT)/g, '$1\u00a0');   // o preço nunca se parte nem se corta
    b.innerHTML = o.meu ? '<i class="fas fa-' + (o.m.vendido ? 'rotate-left' : 'check') + '"></i> ' + esc(T(o.m.vendido ? 'Voltar a vender' : 'Marcar vendido'))
                        : '<i class="fas fa-comment-dots"></i> ' + esc(T('Perguntar'));
    if (!o.el._fcArt) { o.el._fcArt = true; ['load', 'loadedmetadata'].forEach(ev => o.el.addEventListener(ev, colocar)); }
    t.style.visibility = 'hidden'; colocar(); requestAnimationFrame(colocar);
  }
  // no canto inferior direito da própria foto (e nunca por baixo dos botões)
  function colocar() {
    if (!atual) return;
    const { t, barra } = peca(atual.caixa), r = atual.el.getBoundingClientRect();
    const carregou = atual.el.tagName === 'VIDEO' ? atual.el.readyState >= 1 : (atual.el.complete && atual.el.naturalWidth);
    if (!carregou || !r.width) return;
    const topoBarra = barra.getBoundingClientRect().top;
    // nos vídeos fica por cima dos controlos
    const fundo = Math.min(r.bottom - (atual.el.tagName === 'VIDEO' ? 76 : 12), topoBarra - 12);
    t.style.right = Math.max(12, document.documentElement.clientWidth - r.right + 12) + 'px';
    t.style.top = Math.max(60, fundo - t.offsetHeight) + 'px';
    t.style.visibility = '';
  }
  window.addEventListener('resize', colocar);

  // abre o chat com a foto e o artigo certos; o texto pode ser mudado antes de enviar
  function perguntar(m, pub) {
    localStorage.setItem('fc_reply_draft', JSON.stringify({ refId: 'post-' + pub.id, userId: pub.userId, userName: pub.userName, text: texto(m), thumb: m.type === 'video' ? null : m.url }));
    const o = (m.nome || '').trim() ? m.nome.trim() + (Number(m.preco) > 0 ? ' (' + mt(m.preco) + ')' : '') : mt(m.preco);
    location.href = 'mensagen.html?texto=' + encodeURIComponent(T('Olá! Ainda tem este artigo?') + ' ' + o);
  }
  // o dono marca/desmarca "Vendido" nesta foto; no catálogo o artigo fica escondido (ou volta)
  async function alternarVendido(postId, url, userId) {
    const { data, error } = await sb().from('posts').select('media').eq('id', postId).single();
    if (error) throw error;
    const media = data.media || [], alvo = media.find(x => x.url === url);
    if (!alvo) return media;
    const vendido = alvo.vendido !== true;
    if (vendido) alvo.vendido = true; else delete alvo.vendido;
    const r = await sb().from('posts').update({ media }).eq('id', postId);
    if (r.error) throw r.error;
    if (alvo.nome) await sb().from('produtos').update({ disponivel: !vendido }).eq('user_id', userId).eq('foto_url', url).eq('nome', alvo.nome);
    return media;
  }

  window.FCArtigos = { tem, texto, dados, campos, limpar, ler, guardarNoCatalogo, mostrar, perguntar, alternarVendido };
})();
