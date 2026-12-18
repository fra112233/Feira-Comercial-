/* ============================================================
   Feira Comercial — i18n.js : idiomas (português, inglês, francês, espanhol)
   O site é escrito em português; com outro idioma ligado, o ficheiro desse idioma
   (i18n-en.js, i18n-fr.js, i18n-es.js) traduz os textos da interface no próprio
   navegador (incluindo os que aparecem depois, como avisos e janelas).
   O que as pessoas escrevem não é traduzido.
   Escolha guardada no aparelho: localStorage "fc_lang" = "pt" | "en" | "fr" | "es".
   Na conta (avisos e e-mails do servidor) guarda-se "pt" ou "en": o francês e o espanhol recebem-nos em inglês.
   ============================================================ */
(function () {
  var CHAVE = 'fc_lang';
  var lang = 'pt';
  try {
    var g = localStorage.getItem(CHAVE);
    if (g === 'en' || g === 'pt' || g === 'fr' || g === 'es') lang = g;
  } catch (e) {}

  var api = window.FCI18N = {
    lang: lang,
    LINGUAS: ['pt', 'en', 'fr', 'es'],
    NOMES: { pt: 'Português', en: 'English', fr: 'Français', es: 'Español' },
    // idioma guardado na conta (o servidor escreve avisos e e-mails só em português e inglês)
    contaLang: function (l) { return l === 'pt' ? 'pt' : 'en'; },
    // guarda no aparelho e, com sessão iniciada, também na conta (avisos, boas-vindas e e-mails nesse idioma)
    definir: function (l) {
      try { localStorage.setItem(CHAVE, l); } catch (e) {}
      api.guardarNaConta(l).then(function () { location.reload(); }, function () { location.reload(); });
    },
    guardarNaConta: function (l) {
      try {
        if (typeof supabaseClient === 'undefined') return Promise.resolve();
        return supabaseClient.auth.getSession().then(function (r) {
          var s = r && r.data && r.data.session; if (!s) return;
          return Promise.all([
            supabaseClient.from('perfis').update({ idioma: api.contaLang(l) }).eq('id', s.user.id),
            supabaseClient.auth.updateUser({ data: { idioma: api.contaLang(l), idioma_site: l } })
          ]);
        }).catch(function () {});
      } catch (e) { return Promise.resolve(); }
    },
    escolhido: function () { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } },
    alternar: function () { api.escolher(); },
    // janela para escolher o idioma (menu → "Idioma / Language")
    escolher: function () {
      if (document.getElementById('fc-idiomas')) return;
      var fundo = document.createElement('div');
      fundo.id = 'fc-idiomas';
      fundo.setAttribute('data-no-i18n', '');
      fundo.setAttribute('role', 'dialog');
      fundo.setAttribute('aria-label', 'Idioma / Language');
      fundo.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;font:15px Inter,system-ui,sans-serif';
      var caixa = '<div style="background:#18191a;color:#f5f5f5;border:1px solid rgba(243,198,78,.45);border-radius:16px;padding:18px;width:100%;max-width:320px;box-shadow:0 20px 50px rgba(0,0,0,.5)">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><b style="font-size:16px">Idioma / Language</b>' +
        '<button type="button" data-fechar aria-label="Fechar" style="border:none;background:none;color:inherit;font-size:22px;cursor:pointer;line-height:1">&times;</button></div>';
      api.LINGUAS.forEach(function (l) {
        var on = l === lang;
        caixa += '<button type="button" data-l="' + l + '" style="display:flex;align-items:center;gap:12px;width:100%;margin-top:8px;padding:12px 14px;border-radius:12px;cursor:pointer;font:inherit;text-align:left;' +
          (on ? 'background:linear-gradient(135deg,#f3c64e,#d9a52e);color:#111;border:none;font-weight:700' : 'background:rgba(255,255,255,.06);color:inherit;border:1px solid rgba(255,255,255,.12)') + '">' +
          BANDEIRA[l] + '<span style="flex:1">' + api.NOMES[l] + '</span>' + (on ? '<span aria-hidden="true">✓</span>' : '') + '</button>';
      });
      fundo.innerHTML = caixa + '</div>';
      fundo.onclick = function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (e.target === fundo || (b && b.hasAttribute('data-fechar'))) { fundo.remove(); return; }
        if (b && b.getAttribute('data-l')) { var l = b.getAttribute('data-l'); fundo.remove(); if (l !== lang) api.definir(l); }
      };
      document.body.appendChild(fundo);
    },
    t: function (s) { return s; }
  };

  // Bandeiras desenhadas (SVG): os emojis 🇲🇿 🇬🇧 não existem no Windows nem em alguns telemóveis,
  // que mostravam só as letras "MZ" e "GB" no lugar da bandeira.
  var BANDEIRA = {
    pt: '<svg viewBox="0 0 30 20" width="21" height="14" aria-hidden="true" focusable="false" style="flex:none;display:block;border-radius:2px">' +
        '<rect width="30" height="6.2" fill="#007168"/><rect width="30" height=".8" y="6.2" fill="#fff"/><rect width="30" height="6" y="7" fill="#000"/>' +
        '<rect width="30" height=".8" y="13" fill="#fff"/><rect width="30" height="6.2" y="13.8" fill="#FCE100"/>' +
        '<path d="M0 0L13 10L0 20Z" fill="#D21034"/>' +
        '<path d="M5 6.6l.8 2.4h2.5l-2 1.5.8 2.4-2.1-1.5-2.1 1.5.8-2.4-2-1.5h2.5z" fill="#FCE100"/></svg>',
    en: '<svg viewBox="0 0 60 40" width="21" height="14" aria-hidden="true" focusable="false" style="flex:none;display:block;border-radius:2px">' +
        '<rect width="60" height="40" fill="#012169"/>' +
        '<path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/>' +
        '<path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="3"/>' +
        '<path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12"/>' +
        '<path d="M30 0V40M0 20H60" stroke="#C8102E" stroke-width="7"/></svg>',
    fr: '<svg viewBox="0 0 30 20" width="21" height="14" aria-hidden="true" focusable="false" style="flex:none;display:block;border-radius:2px">' +
        '<rect width="10" height="20" fill="#002654"/><rect width="10" height="20" x="10" fill="#fff"/><rect width="10" height="20" x="20" fill="#CE1126"/></svg>',
    es: '<svg viewBox="0 0 30 20" width="21" height="14" aria-hidden="true" focusable="false" style="flex:none;display:block;border-radius:2px">' +
        '<rect width="30" height="20" fill="#AA151B"/><rect width="30" height="10" y="5" fill="#F1BF00"/></svg>'
  };

  // botão PT / EN nas páginas sem menu (entrar, criar conta, recuperar palavra-passe, vídeos)
  function pilula() {
    if (window.FCMenu || document.getElementById('fc-lang') || !document.body) return;
    // só nas páginas de entrada (aceita também "/portal" sem ".html" e letras minúsculas)
    if (!/\/(Portal|Formulario|password|loja)(\.html)?$/i.test(location.pathname) && !/\/$/.test(location.pathname)) return;
    // seletor "PT | EN" no canto de cima (páginas de entrar, criar conta, recuperar palavra-passe…)
    var w = document.createElement('div');
    w.id = 'fc-lang';
    w.setAttribute('data-no-i18n', '');
    w.setAttribute('role', 'group');
    w.setAttribute('aria-label', 'Idioma / Language');
    w.style.cssText = 'position:fixed;top:12px;right:12px;z-index:5000;display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;border:1px solid rgba(243,198,78,.45);background:rgba(22,22,26,.92);font:700 13px Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35)';
    api.LINGUAS.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = BANDEIRA[l] + '<span>' + l.toUpperCase() + '</span>';
      b.title = api.NOMES[l];
      var on = l === lang;
      b.style.cssText = 'border:none;cursor:pointer;display:inline-flex;align-items:center;gap:5px;padding:7px 9px;border-radius:999px;font:inherit;line-height:1;' +(on ? 'background:linear-gradient(135deg,#f3c64e,#d9a52e);color:#111' : 'background:transparent;color:#f3c64e');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.onclick = function () { if (l !== lang) api.definir(l); };
      w.appendChild(b);
    });
    document.body.appendChild(w);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(pilula, 50); });
  else setTimeout(pilula, 50);

  // O site tem a sua própria tradução: o tradutor do Chrome não deve oferecer "Traduzir a página?".
  document.documentElement.setAttribute('translate', 'no');
  document.documentElement.classList.add('notranslate');
  document.documentElement.lang = lang;
  if (lang === 'pt') return;

  // O dicionário e o tradutor (i18n-en.js, i18n-fr.js, i18n-es.js, ~110 KB) só se descarregam para quem usa esse idioma.
  // Em português, cada página carrega só este ficheiro pequeno.
  var src = 'i18n-' + lang + '.js';
  if (document.readyState === 'loading') document.write('<script src="' + src + '"><\/script>');   // carrega já, antes do resto da página
  else { var s = document.createElement('script'); s.src = src; (document.head || document.documentElement).appendChild(s); }
})();
