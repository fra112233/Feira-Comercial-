/* ============================================================
   Feira Comercial — artigos.js
   Um nome e um preço em cada foto/vídeo da mesma publicação.
   • Ao publicar: com 2 ou mais fotos/vídeos, botão "Pôr preços" (opcional, fechado de início) com campos por foto e a opção "Guardar também no catálogo".
   • No feed não se vê nada: o preço só aparece, pequeno, no canto inferior da foto aberta.
   • Na foto aberta: "Perguntar" (a mensagem já leva o artigo) ou, para o dono, "Editar preço" (nome, preço e vendido).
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
    '#art-editar{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}' +
    '#art-editar .cx{width:100%;max-width:440px;box-sizing:border-box;background:var(--bg-card,var(--bg-secondary,#1e293b));color:var(--text-main,var(--text-primary,#f1f5f9));border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom))}' +
    '@media(min-width:600px){#art-editar{align-items:center}#art-editar .cx{border-radius:18px}}' +
    '#art-editar h3{margin:0 0 14px;font-size:18px}#art-editar .ln{display:flex;gap:12px;align-items:flex-start}' +
    '#art-editar .ln img,#art-editar .ln video{width:76px;height:76px;object-fit:cover;border-radius:10px;flex:none;background:#000}#art-editar .cs{flex:1;min-width:0}' +
    '#art-editar label.r{display:block;font-size:12.5px;font-weight:700;color:var(--text-secondary);margin:0 0 4px}' +
    '#art-editar input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:10px;margin-bottom:12px;border-radius:10px;border:1px solid var(--border,var(--border-color,#334155));background:var(--bg-body,var(--bg-primary,#0f172a));color:inherit;font:inherit;font-size:16px}' +
    '#art-editar .v{display:flex;gap:10px;align-items:center;font-size:15px;padding:8px 0;cursor:pointer}#art-editar .v input{width:22px;height:22px;margin:0;accent-color:#1877f2}' +
    '#art-editar .nt{font-size:12.5px;color:var(--text-secondary);margin:6px 0 0}#art-editar .er{font-size:14px;font-weight:600;color:#ff8a8a;margin:8px 0 0}#art-editar .er:empty{display:none}' +
    '#art-editar .bts{display:flex;gap:8px;margin-top:14px}#art-editar .bts button{flex:1;padding:12px;border-radius:12px;border:0;font:inherit;font-weight:700;cursor:pointer;background:var(--hover-bg,rgba(127,127,127,.2));color:inherit}#art-editar .bts .ok{background:var(--primary,#e94560);color:#fff}#art-editar .bts button:disabled{opacity:.6}' +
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
  let atual = null;   // { caixa, el, m, meu, varios, perguntar, editar }
  function peca(caixa) {
    let t = caixa.querySelector('.lb-preco');
    if (!t) { t = document.createElement('span'); t.className = 'lb-preco'; t.setAttribute('data-no-i18n', ''); caixa.appendChild(t); }
    const barra = caixa.querySelector('.lb-barra');
    let b = barra.querySelector('.lb-art');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'lb-art'; b.setAttribute('data-no-i18n', ''); barra.appendChild(b);
      b.onclick = () => { if (atual) (atual.meu ? atual.editar : atual.perguntar)(atual.m); };
      barra.querySelectorAll('button:not(.lb-art)').forEach(x => x.setAttribute('aria-label', x.textContent.trim()));
    }
    return { t, b, barra };
  }
  function mostrar(o) {
    const { t, b, barra } = peca(o.caixa), ha = tem(o.m);
    // o dono também pode pôr preço numa foto que ainda não o tem (só em publicações com várias)
    const podeEditar = !!(o.meu && o.editar && (ha || o.varios)), podePerguntar = !!(!o.meu && ha && o.perguntar && o.m.vendido !== true);
    atual = (ha || podeEditar) ? o : null;
    t.hidden = !ha; b.hidden = !podeEditar && !podePerguntar;
    barra.classList.toggle('com-artigo', !b.hidden);
    if (!atual) return;
    t.textContent = ((o.m.vendido === true ? T('Vendido') + ' · ' : '') + texto(o.m)).replace(/(\d) (?=\d|MT)/g, '$1\u00a0');   // o preço nunca se parte nem se corta
    b.innerHTML = o.meu ? '<i class="fas fa-pen"></i> ' + esc(T(ha ? 'Editar preço' : 'Pôr preço'))
                        : '<i class="fas fa-comment-dots"></i> ' + esc(T('Perguntar'));
    if (!o.el._fcArt) { o.el._fcArt = true; ['load', 'loadedmetadata'].forEach(ev => o.el.addEventListener(ev, colocar)); }
    t.style.visibility = 'hidden'; colocar(); requestAnimationFrame(colocar);
  }
  // no canto inferior direito da própria foto (e nunca por baixo dos botões)
  function colocar() {
    if (!atual || !tem(atual.m)) return;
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
  // guarda o nome, o preço e o "vendido" desta foto; se ela já estiver no catálogo, o produto muda também
  async function guardar(postId, url, userId, novo) {
    const { data, error } = await sb().from('posts').select('media').eq('id', postId).single();
    if (error) throw error;
    const media = data.media || [], alvo = media.find(x => x.url === url);
    if (!alvo) throw new Error(T('Esta foto já não está na publicação.'));
    const nomeAntes = alvo.nome;
    ['nome', 'preco', 'vendido'].forEach(k => { delete alvo[k]; });
    if (novo.nome) alvo.nome = novo.nome;
    if (novo.preco) alvo.preco = novo.preco;
    if (novo.vendido && tem(alvo)) alvo.vendido = true;
    const r = await sb().from('posts').update({ media }).eq('id', postId).select('id');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error(T('Não foi possível guardar.'));
    let catalogo = null;
    if (nomeAntes) catalogo = (await sb().from('produtos').update({ nome: novo.nome || nomeAntes, preco: novo.preco || null, disponivel: !novo.vendido })
      .eq('user_id', userId).eq('foto_url', url).eq('nome', nomeAntes)).error;
    return { media, catalogo };
  }
  // janela pequena do dono: { postId, userId, depois(media) }
  function editar(m, o) {
    const velho = document.getElementById('art-editar'); if (velho) velho.remove();
    const el = document.createElement('div'), foco = document.activeElement; el.id = 'art-editar';
    const u = (window.FC && FC.u) ? FC.u(m.url) : esc(m.url);
    el.innerHTML = '<div class="cx" role="dialog" aria-modal="true" aria-labelledby="ae-t" data-no-i18n><h3 id="ae-t">' + esc(T(tem(m) ? 'Editar preço' : 'Pôr preço')) + '</h3>' +
      '<div class="ln">' + (m.type === 'video' ? '<video src="' + u + '#t=0.1" muted playsinline preload="metadata"></video>' : '<img src="' + u + '" alt="">') +
      '<div class="cs"><label class="r" for="ae-n">' + esc(T('Nome do artigo')) + '</label><input id="ae-n" maxlength="80" autocomplete="off" value="' + esc(m.nome || '') + '">' +
      '<label class="r" for="ae-p">' + esc(T('Preço (MT)')) + '</label><input id="ae-p" type="number" inputmode="numeric" min="1" step="1" value="' + (Number(m.preco) > 0 ? Number(m.preco) : '') + '"></div></div>' +
      '<label class="v"><input type="checkbox" id="ae-v"' + (m.vendido === true ? ' checked' : '') + '><span>' + esc(T('Vendido')) + '</span></label>' +
      '<p class="nt">' + esc(T('Se este artigo estiver no catálogo, também muda lá. Para tirar o preço, deixe os campos vazios.')) + '</p><p class="er" role="alert"></p>' +
      '<div class="bts"><button type="button" class="nao">' + esc(T('Cancelar')) + '</button><button type="button" class="ok">' + esc(T('Guardar')) + '</button></div></div>';
    document.body.appendChild(el);
    const $ = q => el.querySelector(q), er = $('.er'), ok = $('.ok');
    let ocupado = false;
    const fechar = () => { if (ocupado) return; el.remove(); try { foco && foco.focus(); } catch (e) {} };
    const enviar = async () => {
      if (ocupado) return;
      const nome = $('#ae-n').value.trim(), ep = $('#ae-p'), p = ep.value.trim(), preco = Number(p);
      er.textContent = '';
      if (ep.validity.badInput || (p && !(preco >= 1 && preco <= 1e9))) { er.textContent = T('Escreva o preço só com números, por exemplo 1500, ou deixe vazio.'); ep.focus(); return; }
      if ($('#ae-v').checked && !nome && !p) { er.textContent = T('Para marcar como vendido, escreva o nome ou o preço.'); return; }
      ocupado = true; ok.disabled = true; ok.textContent = T('A guardar…');
      try {
        const r = await guardar(o.postId, m.url, o.userId, { nome, preco: p ? Math.round(preco) : null, vendido: $('#ae-v').checked });
        const novo = r.media.find(x => x.url === m.url) || {};
        ['nome', 'preco', 'vendido'].forEach(k => { delete m[k]; }); Object.assign(m, dados(novo));
        ocupado = false; fechar(); o.depois(r.media);
        if (r.catalogo) alert(T('O preço mudou na publicação, mas não no catálogo. Mude-o também em Produtos.'));
      } catch (e) { ocupado = false; ok.disabled = false; ok.textContent = T('Guardar'); er.textContent = (window.FC && FC.traduzirErro) ? FC.traduzirErro(e) : e.message; }
    };
    $('.nao').onclick = fechar; ok.onclick = enviar;
    el.addEventListener('click', e => { if (e.target === el) fechar(); });
    // as setas e o Esc são desta janela, não do visualizador que está por trás
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') fechar(); else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); enviar(); } });
    $('#ae-p').focus();
  }

  window.FCArtigos = { tem, texto, dados, campos, limpar, ler, guardarNoCatalogo, mostrar, perguntar, editar };
})();
