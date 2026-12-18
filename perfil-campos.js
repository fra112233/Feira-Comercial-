/* ============================================================
   Feira Comercial — perfil-campos.js
   Listas e funções partilhadas pelo registo (Formulario.html)
   e pela página de perfil (perfil.html)
   ============================================================ */
window.FCP = (function () {
  const PROVINCIAS = ['Maputo Cidade', 'Maputo Província', 'Gaza', 'Inhambane', 'Sofala', 'Manica',
                      'Tete', 'Zambézia', 'Nampula', 'Cabo Delgado', 'Niassa'];

  // países (código ISO de 2 letras). O nome aparece no idioma escolhido (Intl.DisplayNames).
  const PAISES = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ ' +
    'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GL GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE ' +
    'KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP ' +
    'NR NZ OM PA PE PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO ' +
    'TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW').split(' ');
  const PAISES_TOPO = ['MZ', 'PT', 'ZA', 'AO', 'BR'];   // aparecem primeiro nas listas

  const SETORES = ['Comércio / Loja', 'Restauração e Bebidas', 'Agricultura e Pecuária', 'Construção e Materiais',
                   'Transporte e Logística', 'Tecnologia e Informática', 'Saúde e Farmácia', 'Educação e Formação',
                   'Beleza e Estética', 'Moda e Vestuário', 'Turismo e Hotelaria', 'Serviços Financeiros',
                   'Imobiliário', 'Indústria', 'Eventos e Entretenimento', 'Outro'];

  const GENEROS = ['Masculino', 'Feminino', 'Outro', 'Prefiro não dizer'];

  const DIAS = [
    ['seg', 'Segunda'], ['ter', 'Terça'], ['qua', 'Quarta'], ['qui', 'Quinta'],
    ['sex', 'Sexta'], ['sab', 'Sábado'], ['dom', 'Domingo']
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function lingua() { return (window.FCI18N && FCI18N.lang) || 'pt'; }
  let _nomes = null, _nomesLang = '';
  const NOMES_PT = { MZ: 'Moçambique', PT: 'Portugal', ZA: 'África do Sul', AO: 'Angola', BR: 'Brasil' };
  function nomePais(c) {
    c = String(c || '').toUpperCase();
    if (!c) return '';
    try {
      if (!_nomes || _nomesLang !== lingua()) { _nomesLang = lingua(); _nomes = new Intl.DisplayNames([_nomesLang === 'pt' ? 'pt-PT' : _nomesLang], { type: 'region' }); }
      return _nomes.of(c) || c;
    } catch (e) { return NOMES_PT[c] || c; }
  }
  // <option> dos países (os de cima primeiro, depois por ordem alfabética no idioma escolhido).
  // so: lista de códigos a mostrar (ex.: só os países com contas); contas: { MZ: 12, ... } para mostrar o número.
  function opcoesPaises(atual, vazio, so, contas) {
    const topo = c => { const i = PAISES_TOPO.indexOf(c); return i < 0 ? 99 : i; };
    const lista = (so || PAISES).slice().sort((a, b) => topo(a) - topo(b) || nomePais(a).localeCompare(nomePais(b), lingua()));
    return (vazio ? `<option value="">${esc(window.FC && FC.t ? FC.t(vazio) : vazio)}</option>` : '') +
      lista.map(c => `<option value="${esc(c)}" data-no-i18n ${c === atual ? 'selected' : ''}>${esc(nomePais(c))}${contas && contas[c] ? ' (' + contas[c] + ')' : ''}</option>`).join('');
  }
  // país provável deste aparelho, pelo fuso horário (para o registo vir já escolhido)
  const FUSOS = { 'Africa/Maputo': 'MZ', 'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT', 'Africa/Johannesburg': 'ZA',
    'Africa/Luanda': 'AO', 'America/Sao_Paulo': 'BR', 'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Berlin': 'DE',
    'Europe/Rome': 'IT', 'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Zurich': 'CH', 'Europe/Luxembourg': 'LU', 'Europe/Dublin': 'IE',
    'Europe/Vienna': 'AT', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Warsaw': 'PL', 'Europe/Athens': 'GR',
    'Africa/Harare': 'ZW', 'Africa/Blantyre': 'MW', 'Africa/Lusaka': 'ZM', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Mbabane': 'SZ', 'Africa/Maseru': 'LS',
    'Africa/Gaborone': 'BW', 'Africa/Windhoek': 'NA', 'Africa/Nairobi': 'KE', 'Indian/Antananarivo': 'MG', 'Indian/Comoro': 'KM', 'Indian/Mauritius': 'MU',
    'Atlantic/Cape_Verde': 'CV', 'Africa/Bissau': 'GW', 'Africa/Sao_Tome': 'ST', 'Asia/Dili': 'TL', 'Asia/Dubai': 'AE', 'America/Toronto': 'CA',
    'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'Australia/Sydney': 'AU', 'Asia/Shanghai': 'CN', 'Asia/Kolkata': 'IN' };
  function paisDoAparelho() {
    try { return FUSOS[Intl.DateTimeFormat().resolvedOptions().timeZone] || 'MZ'; } catch (e) { return 'MZ'; }
  }
  function ehMZ(c) { return !c || String(c).toUpperCase() === 'MZ'; }
  function meuPais() { return (window.FC && FC.me && FC.me.country) || 'MZ'; }
  // "Cidade, Província" e o país quando não é o mesmo de quem está a ver
  function local(p, sempreComPais) {
    if (!p) return '';
    const pais = p.country || p.pais || 'MZ';
    const prov = p.province != null ? p.province : p.provincia;
    const cidade = p.city != null ? p.city : p.cidade;
    return [cidade, prov && (ehMZ(pais) && window.FC && FC.t ? FC.t(prov) : prov),
            (sempreComPais || pais !== meuPais()) ? nomePais(pais) : ''].filter(Boolean).join(', ');
  }
  // país + província (Moçambique) ou região escrita à mão (outros países)
  //   pais: <select>, prov: <select> das províncias, reg: <input> da região, rotulo: <label> (opcional)
  function ligarLocal(pais, prov, reg, rotulo) {
    const trocar = () => {
      const mz = ehMZ(pais.value);
      prov.style.display = mz ? '' : 'none';
      reg.style.display = mz ? 'none' : '';
      if (rotulo) rotulo.textContent = window.FC && FC.t ? FC.t(mz ? 'Província' : 'Região / Estado') : (mz ? 'Província' : 'Região / Estado');
    };
    pais.addEventListener('change', trocar);
    trocar();
  }
  // o país conta como filtro só se foi a pessoa a escolhê-lo
  function paisEscolhido(sel) { return !!(sel && sel.value && sel.dataset.auto !== '1'); }
  function lerRegiao(pais, prov, reg) { return (ehMZ(pais.value) ? prov.value : reg.value.trim()) || null; }

  // filtros "País" + "Província / Região" (Amigos, Produtos, Lojas, Anúncios)
  //   empresas: só lojas; aoMudar: volta a procurar. Os países vêm de quem tem conta (locais_perfis).
  async function filtrosLocal(selPais, selProv, empresas, aoMudar, inicial) {
    inicial = inicial || {};
    let dados = [];
    try {
      const r = await supabaseClient.rpc('locais_perfis', { p_empresas: !!empresas });
      if (!r.error && Array.isArray(r.data)) dados = r.data;
    } catch (e) {}
    // ainda ninguém com conta pública (ex.: Lojas sem lojas): o filtro de país não serve para nada
    selPais.style.display = dados.length || inicial.pais ? '' : 'none';
    const contas = {}; dados.forEach(d => { contas[d.pais] = d.n; });
    if (inicial.pais && !contas[inicial.pais]) contas[inicial.pais] = 0;
    selPais.innerHTML = opcoesPaises(inicial.pais || '', 'Todos os países', Object.keys(contas), contas);
    const regioes = c => {
      if (ehMZ(c)) return PROVINCIAS;
      const d = dados.find(x => x.pais === c);
      return ((d && d.regioes) || []).slice().sort((a, b) => a.localeCompare(b, lingua()));
    };
    const encherProv = (atual) => {
      const c = selPais.value;
      const lista = c ? regioes(c) : [];
      selProv.innerHTML = opcoes(lista, atual || '', ehMZ(c) ? 'Todas as províncias' : 'Todas as regiões');
      selProv.style.display = c && lista.length ? '' : 'none';
      if (window.FC && FC.t) selProv.options[0].textContent = FC.t(selProv.options[0].textContent);
    };
    encherProv(inicial.prov);
    // só um país com contas: escolhe-o logo (as províncias ficam à mão, como antes)
    // (escolhido por nós, não pela pessoa: "Nenhuma loja encontrada com esta pesquisa" não se aplica)
    if (!inicial.pais && Object.keys(contas).length === 1) { selPais.value = Object.keys(contas)[0]; selPais.dataset.auto = '1'; encherProv(inicial.prov); }
    selPais.addEventListener('change', () => { delete selPais.dataset.auto; encherProv(''); aoMudar && aoMudar(); });
  }

  function opcoes(lista, atual, vazio) {
    return (vazio ? `<option value="">${esc(vazio)}</option>` : '') +
      lista.map(v => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(v)}</option>`).join('');
  }

  // horário padrão: seg–sex 08:00–17:00, sábado 08:00–13:00, domingo fechado
  function horarioPadrao() {
    const h = {};
    DIAS.forEach(([k]) => { h[k] = { aberto: k !== 'dom', de: '08:00', ate: k === 'sab' ? '13:00' : '17:00' }; });
    return h;
  }

  // HTML dos campos de horário (um por dia), com prefixo para os ids
  function camposHorario(prefixo, horario) {
    const h = horario || horarioPadrao();
    return DIAS.map(([k, nome]) => {
      const d = h[k] || { aberto: false, de: '08:00', ate: '17:00' };
      return `
      <div class="fcp-dia" style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
        <label style="flex:0 0 92px;display:flex;align-items:center;gap:6px;font-weight:600;margin:0;font-size:14px;">
          <input type="checkbox" id="${prefixo}-${k}-aberto" ${d.aberto ? 'checked' : ''}
                 onchange="FCP.alternarDia('${prefixo}','${k}')" style="width:auto;"> ${nome}
        </label>
        <input type="time" id="${prefixo}-${k}-de" value="${esc(d.de || '08:00')}" ${d.aberto ? '' : 'disabled'} style="flex:1;min-width:0;width:auto;padding:6px 4px;font-size:13px;">
        <span style="font-size:13px;">às</span>
        <input type="time" id="${prefixo}-${k}-ate" value="${esc(d.ate || '17:00')}" ${d.aberto ? '' : 'disabled'} style="flex:1;min-width:0;width:auto;padding:6px 4px;font-size:13px;">
        <span id="${prefixo}-${k}-fechado" style="color:#94a3b8;font-size:12px;${d.aberto ? 'display:none' : ''}">Fechado</span>
      </div>`;
    }).join('');
  }

  function alternarDia(prefixo, k) {
    const aberto = document.getElementById(`${prefixo}-${k}-aberto`).checked;
    document.getElementById(`${prefixo}-${k}-de`).disabled = !aberto;
    document.getElementById(`${prefixo}-${k}-ate`).disabled = !aberto;
    document.getElementById(`${prefixo}-${k}-fechado`).style.display = aberto ? 'none' : '';
  }

  function lerHorario(prefixo) {
    const h = {};
    DIAS.forEach(([k]) => {
      h[k] = {
        aberto: document.getElementById(`${prefixo}-${k}-aberto`).checked,
        de: document.getElementById(`${prefixo}-${k}-de`).value || '08:00',
        ate: document.getElementById(`${prefixo}-${k}-ate`).value || '17:00'
      };
    });
    return h;
  }

  // "Aberto agora · fecha às 17:00" / "Fechado · abre segunda às 08:00"
  function estadoAgora(horario) {
    if (!horario) return null;
    const agora = new Date();
    const idx = (agora.getDay() + 6) % 7; // 0 = segunda
    const hhmm = agora.toTimeString().slice(0, 5);
    const hoje = horario[DIAS[idx][0]];
    if (hoje && hoje.aberto && hhmm >= hoje.de && hhmm < hoje.ate) {
      return { aberto: true, texto: `Aberto agora · fecha às ${hoje.ate}` };
    }
    for (let i = 0; i < 7; i++) {
      const j = (idx + i) % 7;
      const d = horario[DIAS[j][0]];
      if (!d || !d.aberto) continue;
      if (i === 0 && hhmm >= d.de) continue;
      const quando = i === 0 ? 'hoje' : (i === 1 ? 'amanhã' : DIAS[j][1].toLowerCase());
      return { aberto: false, texto: `Fechado · abre ${quando} às ${d.de}` };
    }
    return { aberto: false, texto: 'Fechado' };
  }

  function horarioEmLinhas(horario) {
    if (!horario) return '';
    return DIAS.map(([k, nome]) => {
      const d = horario[k];
      const txt = d && d.aberto ? `${esc(d.de)} – ${esc(d.ate)}` : 'Fechado';
      return `<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;">
                <span>${nome}</span><span style="font-weight:600;">${txt}</span></div>`;
    }).join('');
  }

  // número para link do WhatsApp: só dígitos, com 258 (Moçambique) se faltar
  function numeroWhatsApp(n) {
    let d = String(n || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 9 && d.startsWith('8')) d = '258' + d;
    return d;
  }

  function linkSite(url) {
    if (!url) return '';
    return /^https?:\/\//i.test(url) ? url : 'https://' + url;
  }

  // mapa (sem chave de API) a partir das coordenadas ou da morada
  function destinoMapa(p) {
    if (p.latitude != null && p.longitude != null) return `${p.latitude},${p.longitude}`;
    return [p.morada, p.city, p.province, nomePais(p.country || 'MZ')].filter(Boolean).join(', ');
  }
  function mapaEmbed(p) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(destinoMapa(p))}&z=15&output=embed`;
  }
  function linkComoChegar(p) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinoMapa(p))}`;
  }

  // pede a localização ao navegador
  function obterLocalizacao() {
    return new Promise((ok, erro) => {
      if (!navigator.geolocation) { erro(new Error('O navegador não permite obter a localização.')); return; }
      navigator.geolocation.getCurrentPosition(
        pos => ok({ latitude: +pos.coords.latitude.toFixed(6), longitude: +pos.coords.longitude.toFixed(6) }),
        () => erro(new Error('Não foi possível obter a localização. Verifique se deu permissão para usar a localização e se o GPS está ligado.')),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    });
  }

  return { PROVINCIAS, PAISES, nomePais, opcoesPaises, paisDoAparelho, ehMZ, meuPais, local, ligarLocal, lerRegiao, filtrosLocal, paisEscolhido,
           SETORES, GENEROS, DIAS, esc, opcoes, horarioPadrao, camposHorario, alternarDia,
           lerHorario, estadoAgora, horarioEmLinhas, numeroWhatsApp, linkSite, mapaEmbed, linkComoChegar,
           obterLocalizacao };
})();
