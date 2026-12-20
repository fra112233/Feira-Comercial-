/* ============================================================
   Feira Comercial — compras.js
   Mensalidade das empresas comprada DENTRO das apps:
   - iPhone: App Store (In-App Purchase), pelo módulo nativo "Compras" (app-ios/.../ComprasPlugin.swift)
   - Android: Google Play Billing, pela Digital Goods API + Payment Request (app Android / TWA)
   Cada compra é confirmada no servidor (função compras-loja), que pergunta à Apple ou à Google
   e só então estende a mensalidade. Fora das apps (site, e-mail, WhatsApp) continua o pagamento
   por M-Pesa, e-Mola e banco; nada disso aparece aqui.
   Uso: <script src="compras.js"></script> depois de supabase-config.js.
   ============================================================ */
(function () {
  if (window.FCCompras) return;

  // os mesmos ids na App Store Connect e na Play Console (subscrições com renovação automática)
  const PLANOS = [
    { id: 'fc_mensalidade_1m', meses: 1 },
    { id: 'fc_mensalidade_3m', meses: 3 },
    { id: 'fc_mensalidade_6m', meses: 6 },
    { id: 'fc_mensalidade_12m', meses: 12 },
  ];
  const PLAY = 'https://play.google.com/billing';
  const PACOTE = 'com.feiracomercial.app';

  function loja() {
    const a = window.FC && FC.naApp && FC.naApp();
    if (a === 'ios') return FC.plugin && FC.plugin('Compras') ? 'apple' : null;
    if (a === 'android') return ('getDigitalGoodsService' in window) && window.PaymentRequest ? 'google' : null;
    return null;
  }

  let _play = null;
  async function play() {
    if (!_play) _play = window.getDigitalGoodsService(PLAY);
    try { const s = await _play; if (!s) throw new Error('sem serviço'); return s; }
    catch (e) { _play = null; throw e; }
  }

  // confirma uma compra no servidor; devolve {ok, ate, estado} ou lança Error com a mensagem
  async function confirmar(corpo) {
    const s = await FC.getSession();
    if (!s) throw new Error(FC.t('Entre na sua conta outra vez.'));
    const r = await fetch(SUPABASE_URL + '/functions/v1/compras-loja', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(corpo),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.erro || FC.t('Não foi possível confirmar a compra. Tente outra vez daqui a pouco.'));
    return j;
  }

  const FCCompras = {
    PLANOS,
    loja,

    // planos com o preço e o nome que a loja mostra (o preço vem sempre da loja, nunca do site)
    async produtos() {
      const l = loja();
      const ids = PLANOS.map(p => p.id);
      if (l === 'apple') {
        const r = await FC.plugin('Compras').produtos({ ids });
        const m = {}; (r.produtos || []).forEach(p => m[p.id] = p);
        return PLANOS.filter(p => m[p.id]).map(p => Object.assign({}, p, { preco: m[p.id].preco, titulo: m[p.id].titulo }));
      }
      if (l === 'google') {
        const det = await (await play()).getDetails(ids);
        const m = {}; (det || []).forEach(d => m[d.itemId] = d);
        return PLANOS.filter(p => m[p.id]).map(p => {
          const d = m[p.id];
          let preco = '';
          try { preco = new Intl.NumberFormat(navigator.language || 'pt', { style: 'currency', currency: d.price.currency }).format(Number(d.price.value)); }
          catch (e) { preco = d.price.value + ' ' + d.price.currency; }
          return Object.assign({}, p, { preco, titulo: d.title });
        });
      }
      return [];
    },

    // abre a folha de compra da loja; devolve {estado: 'ok'|'cancelado'|'pendente', ate}
    async comprar(id, conta) {
      const l = loja();
      if (l === 'apple') {
        const C = FC.plugin('Compras');
        const r = await C.comprar({ id, conta });
        if (r.estado !== 'comprado') return { estado: r.estado === 'pendente' ? 'pendente' : 'cancelado' };
        const j = await confirmar({ loja: 'apple', transacao: r.transacao });
        await C.terminar({ transacao: r.transacao }).catch(() => {});
        return { estado: 'ok', ate: j.ate };
      }
      if (l === 'google') {
        const pedido = new PaymentRequest([{ supportedMethods: PLAY, data: { sku: id } }],
          { total: { label: 'Total', amount: { currency: 'USD', value: '0' } } });   // o valor é ignorado: o preço é o da Google Play
        let resp;
        try { resp = await pedido.show(); }
        catch (e) { if (e && e.name === 'AbortError') return { estado: 'cancelado' }; throw e; }
        try {
          const j = await confirmar({ loja: 'google', token: resp.details.purchaseToken, produto: id });
          await resp.complete('success');
          return { estado: j.estado === 'pendente' ? 'pendente' : 'ok', ate: j.ate };
        } catch (e) { await resp.complete('fail').catch(() => {}); throw e; }
      }
      throw new Error(FC.t('As compras não estão disponíveis neste aparelho.'));
    },

    // volta a confirmar no servidor as subscrições que a loja diz estarem em vigor
    async restaurar() {
      const l = loja();
      let n = 0, ultimo = null, erro = null;
      // uma compra de outra conta (ex.: duas empresas no mesmo telemóvel) não impede as outras
      const tentar = async corpo => { try { ultimo = await confirmar(corpo); n++; return true; } catch (e) { erro = e; return false; } };
      if (l === 'apple') {
        const C = FC.plugin('Compras');
        const r = await C.restaurar();
        for (const t of r.transacoes || []) {
          if (await tentar({ loja: 'apple', transacao: t.transacao })) await C.terminar({ transacao: t.transacao }).catch(() => {});
        }
      } else if (l === 'google') {
        const lista = await (await play()).listPurchases();
        for (const p of lista || []) {
          if (PLANOS.some(x => x.id === p.itemId)) await tentar({ loja: 'google', token: p.purchaseToken, produto: p.itemId });
        }
      }
      if (!n && erro) throw erro;
      return { n, ate: ultimo && ultimo.ate };
    },

    // cancelar ou mudar de plano: sempre na própria loja
    async gerir() {
      const l = loja();
      if (l === 'apple') return FC.plugin('Compras').gerir();
      if (l === 'google') { window.open('https://play.google.com/store/account/subscriptions?package=' + PACOTE, '_blank'); }
    },

    // Em silêncio, ao abrir a app: compras que ficaram por confirmar (app fechada a meio, renovações,
    // compras aprovadas mais tarde). A Google devolve o dinheiro se a compra não for confirmada em 3 dias.
    async sincronizar() {
      const l = loja();
      if (!l) return;
      if (l === 'apple') {
        const C = FC.plugin('Compras');
        if (!FCCompras._escuta) {
          FCCompras._escuta = true;
          C.addListener('transacao', async t => {
            try { await confirmar({ loja: 'apple', transacao: t.transacao }); await C.terminar({ transacao: t.transacao }); }
            catch (e) { console.warn('compra por confirmar', e); }
          });
        }
        return;
      }
      const chave = 'fc_compras_sinc';
      try { if (Date.now() - Number(localStorage.getItem(chave) || 0) < 6 * 3600 * 1000) return; } catch (e) {}
      try {
        await FCCompras.restaurar();
        try { localStorage.setItem(chave, String(Date.now())); } catch (e) {}
      } catch (e) { console.warn('sincronizar compras', e); }
    },
  };
  window.FCCompras = FCCompras;
})();
