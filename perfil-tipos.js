/* ============================================================
   Feira Comercial — perfil-tipos.js
   Mostra e edita o perfil de forma diferente para EMPRESA e PESSOA.
   Usado por perfil.html (precisa de perfil-campos.js e supabase-config.js).
   ============================================================ */

let perfilAtual = null;          // linha da tabela "perfis" do perfil mostrado
const VER_ID = new URLSearchParams(location.search).get('id'); // perfil.html?id=... → perfil de outra pessoa/empresa
let alvoId = null;               // id do perfil mostrado
let modoVisita = !!VER_ID;       // true quando vejo o perfil de outra pessoa
let localizacaoEditada;          // undefined = não mexer; null = remover; {latitude, longitude} = nova

const ehEmpresa = p => p && p.type === 'empresa';

// ---------- números de burlões (migração 064) ----------
// Se o telefone/WhatsApp de uma conta está na lista de burlas, quem visita vê um aviso vermelho
// e os botões Ligar/WhatsApp não aparecem.
const numeroBurla = new Map();   // id → true/false
async function verNumeroBurla(id) {
  if (!id || numeroBurla.has(id)) return;
  numeroBurla.set(id, false);
  try {
    const { data, error } = await getSB().rpc('contas_numero_burla', { p_ids: [id] });
    if (!error && Array.isArray(data) && data.some(r => r.id === id)) {
      numeroBurla.set(id, true);
      if (perfilAtual && perfilAtual.id === id) aplicarPerfil();
    }
  } catch (e) {}
}
const temNumeroBurla = p => !!(modoVisita && p && numeroBurla.get(p.id));
// número de Moçambique → ligação "Verificar" (página anti-burla), só no perfil de outra pessoa
function comVerificar(valor) {
  const e = FCP.esc;
  if (!valor) return '';
  const m = String(valor).match(/(?:\+?258[\s.-]?)?(8[2-7](?:[\s.-]?\d){7})/);
  if (!modoVisita || !m) return e(valor);
  const n = m[1].replace(/\D/g, '');
  return e(valor) + ` <a href="verificar-numero.html?n=${n}" target="_blank" rel="noopener" title="${e(FC.t('Ver se este número está na lista de burlas'))}" style="display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;text-decoration:none;background:rgba(243,198,78,.16);color:#b8860b;white-space:nowrap;"><i class="fas fa-shield-halved"></i> ${FC.t('Verificar')}</a>`;
}
function avisoNumeroBurla() {
  return `<div role="alert" style="display:flex;gap:10px;align-items:flex-start;margin:10px 0 4px;padding:10px 12px;border-radius:var(--radius-md);background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.5);color:#ef4444;font-size:13px;line-height:1.45;">
      <i class="fas fa-triangle-exclamation" style="margin-top:2px"></i>
      <span><b>${FC.t('O número desta conta está na lista de burlas da Feira Comercial.')}</b> ${FC.t('Não envie dinheiro nem códigos. Escondemos os botões de ligar e WhatsApp.')}</span></div>`;
}

function linhaInfo(icone, rotulo, valorHtml) {
  if (!valorHtml) return '';
  return `<div class="info-item">
            <div class="info-icon"><i class="fas ${icone}"></i></div>
            <div class="info-label">${rotulo}</div>
            <div class="info-value" style="text-align:right;word-break:break-word;">${valorHtml}</div>
          </div>`;
}

function moradaCompleta(p) {
  // o país aparece quando não é o mesmo de quem está a ver (ex.: uma loja em Portugal vista de Moçambique)
  const pais = p.country && !FCP.ehMZ(p.country) || (p.country && p.country !== FCP.meuPais()) ? FCP.nomePais(p.country) : '';
  return [p.morada, p.city, p.province, pais].filter(Boolean).join(', ');
}

function botoesContacto(p) {
  const e = FCP.esc;
  if (temNumeroBurla(p)) return avisoNumeroBurla();
  const wa = FCP.numeroWhatsApp(p.whatsapp || (ehEmpresa(p) ? '' : p.phone));
  const estilo = 'display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:var(--radius-md);font-size:13px;font-weight:600;text-decoration:none;';
  return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
      ${p.phone ? `<a href="tel:${e(p.phone.replace(/\s/g, ''))}" ${p.id ? `data-fc-evento="ligar" data-empresa="${e(p.id)}"` : ''} style="${estilo}background:var(--primary);color:#fff;"><i class="fas fa-phone"></i> Ligar</a>` : ''}
      ${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener" ${p.id ? `data-fc-evento="whatsapp" data-empresa="${e(p.id)}"` : ''} style="${estilo}background:#25d366;color:#fff;"><i class="fab fa-whatsapp"></i> WhatsApp</a>` : ''}
      ${p.email ? `<a href="mailto:${e(p.email)}" ${p.id ? `data-fc-evento="email" data-empresa="${e(p.id)}"` : ''} style="${estilo}background:var(--bg-tertiary);color:var(--text-primary);"><i class="fas fa-envelope"></i> E-mail</a>` : ''}
    </div>`;
}

// ---------- cartões de informação ----------
function cartoesEmpresa(p, completo) {
  const e = FCP.esc;
  const estado = FCP.estadoAgora(p.opening_hours);
  const site = p.website ? `<a href="${e(FCP.linkSite(p.website))}" target="_blank" rel="noopener" data-fc-evento="site" data-empresa="${e(p.id || '')}" style="color:var(--primary);">${e(p.website)}</a>` : '';
  const temLocal = p.latitude != null || p.morada;

  const contactos = `
    <div class="info-card">
      <div class="info-card-title"><i class="fas fa-address-book"></i> Contactos</div>
      ${linhaInfo('fa-phone', 'Telefone', comVerificar(p.phone))}
      ${linhaInfo('fa-comment', 'WhatsApp', comVerificar(p.whatsapp))}
      ${linhaInfo('fa-envelope', 'E-mail', e(p.email))}
      ${linhaInfo('fa-globe', 'Website', site)}
      ${linhaInfo('fa-thumbs-up', 'Facebook', e(p.facebook))}
      ${linhaInfo('fa-camera', 'Instagram', e(p.instagram))}
      ${botoesContacto(p)}
    </div>`;

  const horario = p.opening_hours ? `
    <div class="info-card">
      <div class="info-card-title"><i class="fas fa-clock"></i> Horário de trabalho</div>
      ${estado ? `<div style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;margin-bottom:10px;
                  background:${estado.aberto ? 'rgba(34,197,94,.15)' : 'rgba(239,68,68,.15)'};
                  color:${estado.aberto ? '#16a34a' : '#dc2626'};">${e(estado.texto)}</div>` : ''}
      <div style="font-size:13px;color:var(--text-secondary);">${FCP.horarioEmLinhas(p.opening_hours)}</div>
    </div>` : '';

  const local = temLocal ? `
    <div class="info-card">
      <div class="info-card-title"><i class="fas fa-map-marker-alt"></i> Localização</div>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">${e(moradaCompleta(p))}</div>
      ${completo ? `<iframe src="${FCP.mapaEmbed(p)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
                     style="width:100%;height:220px;border:0;border-radius:var(--radius-md);"></iframe>` : ''}
      <a href="${FCP.linkComoChegar(p)}" target="_blank" rel="noopener"
         style="display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:8px 12px;border-radius:var(--radius-md);
                background:var(--primary);color:#fff;font-size:13px;font-weight:600;text-decoration:none;">
         <i class="fas fa-route"></i> Como chegar</a>
    </div>` : '';

  const sobre = completo ? `
    <div class="info-card">
      <div class="info-card-title"><i class="fas fa-building"></i> Sobre a empresa</div>
      ${linhaInfo('fa-industry', 'Setor', e(p.sector && FC.tLista(p.sector)))}
      ${modoVisita ? '' : linhaInfo('fa-id-card', 'NUIT <small style="opacity:.7">(só você vê)</small>', e(p.nuit))}
      ${p.bio ? `<p style="font-size:13px;color:var(--text-secondary);margin-top:10px;line-height:1.5;" data-no-i18n>${e(p.bio)}</p>` : ''}
    </div>` : '';

  return completo ? sobre + contactos + horario + local : contactos + horario + local;
}

function cartoesPessoa(p) {
  const e = FCP.esc;
  return `
    <div class="info-card">
      <div class="info-card-title"><i class="fas fa-user"></i> Informações pessoais</div>
      ${linhaInfo('fa-user', 'Nome', '<span data-no-i18n>' + e(p.full_name) + '</span>')}
      ${linhaInfo('fa-venus-mars', 'Género', e(p.gender))}
      ${linhaInfo('fa-mobile-alt', 'Celular', comVerificar(p.phone))}
      ${linhaInfo('fa-envelope', 'E-mail', e(p.email))}
      ${linhaInfo('fa-home', 'Morada', e(moradaCompleta(p)))}
      ${modoVisita ? '' : `<p style="font-size:12px;color:var(--text-secondary);margin-top:10px;"><i class="fas fa-lock"></i> O seu celular, e-mail e morada só são visíveis para si.</p>`}
      ${botoesContacto(p)}
    </div>`;
}

// ---------- aplicar o perfil à página ----------
function aplicarPerfil() {
  const p = perfilAtual;
  if (!p) return;
  ajustarPublicar();
  const e = FCP.esc;

  if (modoVisita) {
    verNumeroBurla(p.id);
    // perfil de outra pessoa: não mexer no meu nome/foto guardados
    setTxt('userName', p.full_name || 'Utilizador');
    { const n = document.getElementById('userName'); if (n && p.id) n.setAttribute('data-selo', p.id); }
    const foto = p.avatar_url || ('https://ui-avatars.com/api/?name=' + encodeURIComponent(p.full_name || 'U') + '&background=random&color=fff&size=256');
    const img = document.getElementById('profileImg'); if (img) img.src = foto;
  } else {
    if (p.full_name) definirNome(p.full_name);
    if (p.avatar_url) definirAvatar(p.avatar_url);
  }
  if (p.username) setTxt('profileHandle', '@' + p.username);

  const bio = document.getElementById('dispBio');
  if (bio) {
    bio.textContent = p.bio || (ehEmpresa(p) ? (p.sector || '') : '');
    bio.style.display = bio.textContent ? '' : 'none';
  }
  setTxt('dispMorada', moradaCompleta(p) || FC.t('Localização não indicada'));

  const site = document.getElementById('dispWebsite');
  if (site) {
    site.closest('.profile-meta-item').style.display = p.website ? '' : 'none';
    site.innerHTML = p.website ? `<a href="${e(FCP.linkSite(p.website))}" target="_blank" rel="noopener" data-fc-evento="site" data-empresa="${e(p.id || '')}" style="color:inherit;">${e(p.website)}</a>` : '';
  }
  if (p.created_at) {
    const d = new Date(p.created_at);
    setTxt('dispDesde', 'Membro desde ' + d.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }));   // 'short' dava "10/2026" em pt-PT
  }

  const selo = document.getElementById('tipoBadge');
  if (selo) {
    selo.innerHTML = ehEmpresa(p)
      ? `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:rgba(99,102,241,.15);color:var(--primary);font-size:12px;font-weight:700;">
           <i class="fas fa-building"></i> Empresa${p.sector ? ' · ' + e(FC.tLista(p.sector)) : ''}</span>`
      : `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:var(--bg-tertiary);color:var(--text-secondary);font-size:12px;font-weight:700;">
           <i class="fas fa-user"></i> Pessoa</span>`;
    // a quem visita: conta suspensa ou conta nova (sem coroa nem selo oficial) — ajuda a evitar burlas
    const seloP = window.FC && FC._selos ? FC._selos.get(p.id) : null;
    const pilula = (cor, fundo, txt) => ` <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:${fundo};color:${cor};font-size:12px;font-weight:700;margin-top:6px;">${txt}</span>`;
    if (modoVisita && p.bloqueado) selo.innerHTML += pilula('#ef4444', 'rgba(239,68,68,.15)', '🚫 Conta suspensa pela Feira Comercial');
    else if (temNumeroBurla(p)) selo.innerHTML += pilula('#ef4444', 'rgba(239,68,68,.15)', '🚫 ' + e(FC.t('Número na lista de burlas')));
    else if (modoVisita && !seloP && p.created_at && window.FCBurlas && FCBurlas.contaNova(p.created_at))
      selo.innerHTML += pilula('#d97706', 'rgba(245,158,11,.15)', '🆕 ' + e(FCBurlas.frase(p.created_at)));
  }

  if (window.FC && FC._selos && FC._selos.has(p.id) && typeof mostrarCartaoOficial === 'function') mostrarCartaoOficial();

  const info = document.getElementById('infoTipo');
  if (info) info.innerHTML = ehEmpresa(p) ? cartoesEmpresa(p, true) : cartoesPessoa(p);
  const lado = document.getElementById('sidebarTipo');
  if (lado) lado.innerHTML = ehEmpresa(p) ? cartoesEmpresa(p, false) : cartoesPessoa(p);

  const tabInfo = document.querySelector('.tab-btn[onclick*="\'info\'"]');
  if (tabInfo) tabInfo.innerHTML = ehEmpresa(p) ? '<i class="fas fa-building"></i> Empresa' : '<i class="fas fa-info-circle"></i> Sobre';
}

// ---------- editar ----------
function campo(id, rotulo, valor, tipo = 'text', extra = '') {
  return `<div class="form-group"><label for="${id}">${rotulo}</label>
          <input type="${tipo}" id="${id}" value="${FCP.esc(valor || '')}" ${extra}></div>`;
}
function lista(id, rotulo, opcoes, valor) {
  return `<div class="form-group"><label for="${id}">${rotulo}</label>
          <select id="${id}" style="width:100%;padding:10px;background:var(--bg-tertiary);border:1px solid var(--border-color);border-radius:var(--radius-md);color:var(--text-primary);font-size:14px;">
            ${FCP.opcoes(opcoes, valor, 'Escolher...')}</select></div>`;
}

function textoLocalizacao() {
  const p = perfilAtual || {};
  const loc = localizacaoEditada === undefined
    ? (p.latitude != null ? { latitude: p.latitude, longitude: p.longitude } : null)
    : localizacaoEditada;
  return loc ? `📍 Guardada: ${loc.latitude}, ${loc.longitude}` : 'Sem localização no mapa (usa-se a morada).';
}

async function editarUsarLocalizacao() {
  const hint = document.getElementById('ed-loc-hint');
  hint.textContent = 'A obter localização...';
  try {
    localizacaoEditada = await FCP.obterLocalizacao();
    hint.textContent = textoLocalizacao();
  } catch (err) { hint.textContent = err.message; }
}
function editarRemoverLocalizacao() {
  localizacaoEditada = null;
  document.getElementById('ed-loc-hint').textContent = textoLocalizacao();
}

function loadEditFormData() {
  const p = perfilAtual || {};
  const empresa = ehEmpresa(p);
  localizacaoEditada = undefined;
  const corpo = document.getElementById('editTipo');
  if (!corpo) return;

  let html = `<div class="form-section-title" style="margin-top:0;border-top:none;padding-top:0;">${empresa ? 'Empresa' : 'Dados pessoais'}</div>`;
  html += campo('ed-nome', empresa ? 'Nome da empresa' : 'Nome completo', p.full_name);
  if (empresa) {
    html += lista('ed-setor', 'Setor de atividade', FCP.SETORES, p.sector);
    html += `<div class="form-group"><label for="ed-bio">O que a empresa faz</label>
             <textarea id="ed-bio" placeholder="Produtos, serviços, entregas...">${FCP.esc(p.bio || '')}</textarea></div>`;
    html += campo('ed-nuit', 'NUIT', p.nuit, 'text', 'inputmode="numeric" maxlength="9"');
  } else {
    html += lista('ed-genero', 'Género', FCP.GENEROS, p.gender);
    html += `<div class="form-group"><label for="ed-bio">Sobre mim <span style="font-weight:400;color:var(--text-tertiary)">(opcional)</span></label>
             <textarea id="ed-bio">${FCP.esc(p.bio || '')}</textarea></div>`;
  }

  html += `<div class="form-section-title">Contacto</div>`;
  html += campo('ed-telefone', empresa ? 'Telefone' : 'Celular', p.phone, 'tel', 'placeholder="+258 8X XXX XXXX"');
  if (empresa) {
    html += campo('ed-whatsapp', 'WhatsApp', p.whatsapp, 'tel', 'placeholder="+258 8X XXX XXXX"');
    html += campo('ed-website', 'Website', p.website, 'text', 'placeholder="www.minhaempresa.co.mz"');
    html += campo('ed-facebook', 'Facebook', p.facebook, 'text', 'placeholder="facebook.com/minhaempresa"');
    html += campo('ed-instagram', 'Instagram', p.instagram, 'text', 'placeholder="@minhaempresa"');
  }
  html += `<div class="form-group"><label>E-mail</label>
           <input type="email" value="${FCP.esc(p.email || '')}" disabled style="opacity:.7;">
           <small style="color:var(--text-tertiary);font-size:12px;">É o e-mail da conta (usado para entrar).</small></div>`;

  html += `<div class="form-section-title">${empresa ? 'Localização' : 'Morada'}</div>`;
  html += campo('ed-morada', 'Morada', p.morada, 'text', 'placeholder="Av. / Rua, número, bairro"');
  const estilo = 'width:100%;padding:10px;background:var(--bg-tertiary);border:1px solid var(--border-color);border-radius:var(--radius-md);color:var(--text-primary);font-size:14px;';
  const paisAtual = p.country || 'MZ', mz = FCP.ehMZ(paisAtual);
  html += `<div class="form-group"><label for="ed-pais">País</label>
           <select id="ed-pais" style="${estilo}">${FCP.opcoesPaises(paisAtual)}</select></div>`;
  html += `<div class="form-group"><label for="ed-provincia" id="ed-rot-provincia">Província</label>
           <select id="ed-provincia" style="${estilo}">${FCP.opcoes(FCP.PROVINCIAS, mz ? p.province : '', 'Escolher...')}</select>
           <input type="text" id="ed-regiao" maxlength="60" placeholder="Ex: Lisboa" value="${mz ? '' : FCP.esc(p.province || '')}"></div>`;
  html += campo('ed-cidade', 'Cidade / Distrito', p.city);
  if (empresa) {
    html += `<div class="form-group"><label>Ponto no mapa</label>
             <div style="display:flex;gap:8px;flex-wrap:wrap;">
               <button type="button" class="btn btn-secondary" onclick="editarUsarLocalizacao()"><i class="fas fa-location-crosshairs"></i> Usar localização atual</button>
               <button type="button" class="btn btn-secondary" onclick="editarRemoverLocalizacao()">Remover</button>
             </div>
             <small id="ed-loc-hint" style="display:block;margin-top:6px;color:var(--text-tertiary);font-size:12px;">${FCP.esc(textoLocalizacao())}</small></div>`;
    html += `<div class="form-section-title">Horário de trabalho</div>
             <div class="form-group">${FCP.camposHorario('ed', p.opening_hours || FCP.horarioPadrao())}</div>`;
  }
  corpo.innerHTML = html;
  FCP.ligarLocal(document.getElementById('ed-pais'), document.getElementById('ed-provincia'), document.getElementById('ed-regiao'), document.getElementById('ed-rot-provincia'));
}

async function savePerfil() {
  const p = perfilAtual;
  if (!p || !meuId) { alert('A sua sessão terminou. Entre outra vez na sua conta.'); return; }
  const v = id => { const el = document.getElementById(id); return el ? el.value.trim() : undefined; };
  const empresa = ehEmpresa(p);

  const upd = {
    full_name: v('ed-nome') || p.full_name,
    bio: v('ed-bio') || null,
    phone: v('ed-telefone') || null,
    morada: v('ed-morada') || null,
    country: v('ed-pais') || p.country || 'MZ',
    province: FCP.lerRegiao(document.getElementById('ed-pais'), document.getElementById('ed-provincia'), document.getElementById('ed-regiao')),
    city: v('ed-cidade') || null
  };
  if (empresa) {
    Object.assign(upd, {
      sector: v('ed-setor') || null,
      nuit: v('ed-nuit') || null,
      whatsapp: v('ed-whatsapp') || null,
      website: v('ed-website') || null,
      facebook: v('ed-facebook') || null,
      instagram: v('ed-instagram') || null,
      opening_hours: FCP.lerHorario('ed')
    });
    if (localizacaoEditada !== undefined) {
      upd.latitude = localizacaoEditada ? localizacaoEditada.latitude : null;
      upd.longitude = localizacaoEditada ? localizacaoEditada.longitude : null;
    }
  } else {
    upd.gender = v('ed-genero') || null;
  }

  const botao = document.querySelector('#modalEdit .btn-primary');
  if (botao) { botao.disabled = true; botao.textContent = 'A guardar...'; }
  const { error } = await getSB().from('perfis').update(upd).eq('id', meuId);
  const data = error ? null : (await FC.lerPerfil(meuId)).data;
  if (botao) { botao.disabled = false; botao.textContent = 'Guardar'; }
  if (error) {
    if (error.hint === 'numero_burla' || /lista de burlas/i.test(error.message || '')) {
      // avisa a equipa (só conta se o número estiver mesmo na lista) e explica à pessoa
      [upd.phone, upd.whatsapp].filter(Boolean).forEach(n => getSB().rpc('avisar_tentativa_numero', { p_numero: n }).then(() => {}, () => {}));
      alert(FC.t('Este número está na lista de burlas da Feira Comercial. Use outro número. Se o número é seu e acha que é um engano, fale com a equipa: suporte@feira-comercial.com'));
      return;
    }
    alert('Não foi possível guardar: ' + FC.traduzirErro(error)); return;
  }

  perfilAtual = data || Object.assign({}, p, upd);
  guardarPerfilLocal();
  aplicarPerfil();
  try { localStorage.removeItem('fc_profile'); localStorage.removeItem('fc_feed_v2'); } catch (e) {}
  closeModals();
  showToast('Perfil atualizado com sucesso!');
}

// cache local do perfil (só para mostrar logo ao abrir a página)
function guardarPerfilLocal() {
  if (!perfilAtual) return;
  try {
    localStorage.setItem('fc_perfil_v2', JSON.stringify(perfilAtual));
    if (perfilAtual.full_name) localStorage.setItem('fc_name', perfilAtual.full_name);
  } catch (e) {}
}

function carregarPerfilLocal() {
  try {
    const p = JSON.parse(localStorage.getItem('fc_perfil_v2') || 'null');
    if (p && p.id) { perfilAtual = p; aplicarPerfil(); }
  } catch (e) {}
}

// número real de seguidores / seguindo (tabela followers)
async function contarSeguidores() {
  if (!alvoId) return;
  const sb = getSB();
  const [a, b] = await Promise.all([
    sb.from('followers').select('id', { count: 'exact', head: true }).eq('following_id', alvoId),
    sb.from('followers').select('id', { count: 'exact', head: true }).eq('follower_id', alvoId)
  ]);
  if (!a.error) setTxt('seguidoresCount', a.count || 0);
  if (!b.error) setTxt('seguindoCount', b.count || 0);
}

// ---------- ver o perfil de outra pessoa / empresa ----------
function prepararModoVisita() {
  modoVisita = true;
  const dono = document.getElementById('acoesDono'); if (dono) dono.style.display = 'none';
  const visita = document.getElementById('acoesVisita'); if (visita) visita.style.display = '';
  document.querySelectorAll('.profile-pic-edit, .create-post-card').forEach(el => el.style.display = 'none');
  const vazio = document.getElementById('emptyState');
  if (vazio) vazio.innerHTML = '<p>Sem publicações nas últimas 7 semanas.<br><small>As fotos e vídeos antigos ficam no separador Média.</small></p>';
}

function mostrarModoDono() {
  modoVisita = false;
  const dono = document.getElementById('acoesDono'); if (dono) dono.style.display = '';
  const visita = document.getElementById('acoesVisita'); if (visita) visita.style.display = 'none';
  document.querySelectorAll('.profile-pic-edit, .create-post-card').forEach(el => el.style.display = '');
  ajustarPublicar();
}

// Só as empresas fazem publicações no feed (as pessoas usam os Stories)
function ajustarPublicar() {
  if (modoVisita) return;
  const empresa = (window.FC && FC.podePublicar) ? FC.podePublicar(perfilAtual)
    : ehEmpresa(perfilAtual) && (!window.FC || !FC.mensalidade || FC.mensalidade(perfilAtual).pode);
  const b = document.getElementById('btnPublicar'); if (b) b.style.display = empresa ? '' : 'none';
  document.querySelectorAll('.create-post-card').forEach(el => el.style.display = empresa ? '' : 'none');
}

let sigoEste = false;
function desenharBotaoSeguir() {
  const b = document.getElementById('btnSeguir');
  if (!b) return;
  b.innerHTML = sigoEste ? '<i class="fas fa-check"></i> A seguir' : '<i class="fas fa-plus"></i> Seguir';
  b.className = 'btn ' + (sigoEste ? 'btn-secondary' : 'btn-primary');
}

async function verificarSeSigo() {
  const { data } = await getSB().from('followers').select('id')
    .eq('follower_id', meuId).eq('following_id', alvoId).maybeSingle();
  sigoEste = !!data;
  desenharBotaoSeguir();
}

async function alternarSeguirPerfil() {
  if (!meuId || !alvoId || meuId === alvoId) return;
  const b = document.getElementById('btnSeguir'); if (b) b.disabled = true;
  const sb = getSB();
  const { error } = sigoEste
    ? await sb.from('followers').delete().eq('follower_id', meuId).eq('following_id', alvoId)
    : await sb.from('followers').insert({ follower_id: meuId, following_id: alvoId, created_at: Date.now() });
  if (b) b.disabled = false;
  if (error) { alert('Não foi possível: ' + FC.traduzirErro(error)); return; }
  sigoEste = !sigoEste;
  desenharBotaoSeguir();
  contarSeguidores();
  showToast(sigoEste ? FC.t('Agora segue') + ' ' + (perfilAtual ? perfilAtual.full_name : '') : FC.t('Deixou de seguir'));
  FC.toque(sigoEste ? 'sucesso' : 'leve');
}

// ---------- bloquear / desbloquear a partir do perfil ----------
// Quem bloqueia deixa de ver as publicações, comentários, vídeos, stories e Lives desta conta,
// e ela deixa de lhe poder enviar mensagens e de comentar no que publica (regras na base de dados).
let bloqueeiEste = false;
function desenharBotaoBloquear() {
  const b = document.getElementById('btnBloquear');
  if (!b) return;
  b.innerHTML = bloqueeiEste ? '<i class="fas fa-unlock"></i><span class="rot"> Desbloquear</span>' : '<i class="fas fa-ban"></i><span class="rot"> Bloquear</span>';
  b.title = bloqueeiEste ? 'Desbloquear' : 'Bloquear';
  b.setAttribute('aria-label', b.title);
}

async function verificarSeBloqueei() {
  if (!meuId || !alvoId || meuId === alvoId) return;
  const { data } = await getSB().from('bloqueios').select('blocked_id')
    .eq('blocker_id', meuId).eq('blocked_id', alvoId).maybeSingle();
  bloqueeiEste = !!data;
  desenharBotaoBloquear();
}

async function alternarBloqueioPerfil() {
  if (!meuId || !alvoId || meuId === alvoId) return;
  const nome = (perfilAtual && perfilAtual.full_name) || 'esta conta';
  if (!bloqueeiEste && !confirm(FC.t('Bloquear') + ' ' + nome + '?\n\n' +
      FC.t('Deixa de ver as publicações, vídeos, stories e comentários desta conta, e ela deixa de lhe poder enviar mensagens ou comentar no que publica. Pode desbloquear quando quiser.'))) return;
  const b = document.getElementById('btnBloquear'); if (b) b.disabled = true;
  const sb = getSB();
  const { error } = bloqueeiEste
    ? await sb.from('bloqueios').delete().eq('blocker_id', meuId).eq('blocked_id', alvoId)
    : await sb.from('bloqueios').insert({ blocker_id: meuId, blocked_id: alvoId });
  if (b) b.disabled = false;
  if (error) { alert('Não foi possível: ' + FC.traduzirErro(error)); return; }
  bloqueeiEste = !bloqueeiEste;
  desenharBotaoBloquear();
  // deixar de seguir quem se bloqueia
  if (bloqueeiEste && sigoEste) {
    await sb.from('followers').delete().eq('follower_id', meuId).eq('following_id', alvoId);
    sigoEste = false; desenharBotaoSeguir(); contarSeguidores();
  }
  showToast(bloqueeiEste ? nome + ' ' + FC.t('foi bloqueado.') : nome + ' ' + FC.t('foi desbloqueado.'));
  if (bloqueeiEste) setTimeout(() => location.reload(), 900);   // as publicações desta conta desaparecem
}
