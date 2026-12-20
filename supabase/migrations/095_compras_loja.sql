-- Mensalidade comprada dentro das apps (App Store e Google Play).
--
-- Nas apps a empresa subscreve com a compra da própria loja (In-App Purchase / Google Play Billing).
-- Fora das apps (site, e-mail, WhatsApp) continua o pagamento por M-Pesa, e-Mola e banco (SIMO).
-- As duas formas estendem a mesma data: perfis.assinatura_ate.
--
-- Quem escreve aqui é só a função do servidor "compras-loja" (service_role), depois de confirmar
-- a compra diretamente na Apple ou na Google. O telemóvel nunca diz sozinho que pagou.

create table if not exists public.compras_loja (
  id          bigint generated always as identity primary key,
  loja        text not null check (loja in ('apple', 'google')),
  empresa_id  uuid references public.perfis(id) on delete set null,
  produto     text not null,
  original    text not null,          -- Apple: originalTransactionId · Google: purchaseToken da 1.ª compra
  transacao   text,                   -- Apple: transactionId mais recente · Google: latestOrderId
  token       text,                   -- Google: purchaseToken atual
  expira      timestamptz,
  estado      text not null default 'ativa'
              check (estado in ('ativa', 'cancelada', 'expirada', 'reembolsada', 'pendente', 'substituida')),
              -- cancelada = a renovação automática foi desligada, mas continua válida até "expira"
  renova      boolean,
  ate_antes   timestamptz,            -- assinatura_ate antes de esta compra a estender (para reembolsos)
  ambiente    text,                   -- Production | Sandbox | teste
  criado      timestamptz not null default now(),
  atualizado  timestamptz not null default now(),
  unique (loja, original)
);
create index if not exists compras_loja_empresa on public.compras_loja (empresa_id);

alter table public.compras_loja enable row level security;
drop policy if exists "compras_loja: ver as minhas" on public.compras_loja;
create policy "compras_loja: ver as minhas" on public.compras_loja
  for select to authenticated
  using (empresa_id = (select auth.uid()) or (select public.sou_admin()));
-- sem políticas de escrita: só o service_role (função compras-loja) escreve

-- A empresa tem uma subscrição da loja que se renova sozinha? (não precisa de lembretes para pagar)
create or replace function public.subscricao_loja_renova(p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from compras_loja c
                  where c.empresa_id = p_uid and c.estado = 'ativa' and coalesce(c.renova, true)
                    and c.expira > now());
$$;
revoke all on function public.subscricao_loja_renova(uuid) from public, anon, authenticated;

-- Aplica o estado de uma compra confirmada pela loja.
-- p_empresa: a conta que fez o pedido (null quando vem de uma notificação da loja).
-- p_ligado: compra anterior que esta substitui (Google: linkedPurchaseToken, ao mudar de plano).
create or replace function public.aplicar_compra_loja(
  p_loja text, p_empresa uuid, p_produto text, p_original text, p_transacao text, p_token text,
  p_expira timestamptz, p_estado text, p_renova boolean, p_ambiente text, p_ligado text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c compras_loja%rowtype;
  dono uuid;
  e perfis%rowtype;
  novo_ate timestamptz;
begin
  if p_loja not in ('apple', 'google') or coalesce(p_original, '') = '' then
    raise exception 'Compra inválida.' using errcode = 'P0001';
  end if;

  select * into c from compras_loja where loja = p_loja and original = p_original for update;
  dono := c.empresa_id;
  -- mudança de plano na Google: a conta vem da compra anterior
  if dono is null and p_ligado is not null then
    select empresa_id into dono from compras_loja where loja = p_loja and original = p_ligado;
    update compras_loja set estado = 'substituida', atualizado = now() where loja = p_loja and original = p_ligado;
  end if;
  if dono is not null and p_empresa is not null and dono <> p_empresa then
    raise exception 'Esta compra pertence a outra conta da Feira Comercial.' using errcode = 'P0001';
  end if;
  dono := coalesce(dono, p_empresa);
  if dono is null then
    return jsonb_build_object('ok', false, 'motivo', 'compra sem conta');
  end if;

  select * into e from perfis where id = dono for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'conta apagada'); end if;
  if e.type <> 'empresa' then
    raise exception 'Só as contas de empresa podem subscrever.' using errcode = 'P0001';
  end if;

  if c.id is null then
    insert into compras_loja (loja, empresa_id, produto, original, transacao, token, expira, estado, renova, ate_antes, ambiente)
    values (p_loja, dono, p_produto, p_original, p_transacao, p_token, p_expira, p_estado, p_renova, e.assinatura_ate, p_ambiente)
    returning * into c;
  else
    update compras_loja
       set empresa_id = dono, produto = p_produto, transacao = coalesce(p_transacao, transacao),
           token = coalesce(p_token, token), expira = coalesce(p_expira, expira), estado = p_estado,
           renova = p_renova, ambiente = coalesce(p_ambiente, ambiente), atualizado = now()
     where id = c.id;
  end if;

  if p_estado in ('ativa', 'cancelada') and p_expira > now() then
    update perfis set assinatura_ate = greatest(coalesce(assinatura_ate, now()), p_expira) where id = dono;
  elsif p_estado = 'reembolsada' then
    -- só tira o tempo se a data atual ainda é a que esta compra deu (um pagamento M-Pesa feito depois fica)
    update perfis set assinatura_ate = greatest(coalesce(c.ate_antes, now()), now())
     where id = dono and assinatura_ate is not distinct from coalesce(c.expira, p_expira);
  end if;

  select assinatura_ate into novo_ate from perfis where id = dono;
  return jsonb_build_object('ok', true, 'estado', p_estado, 'expira', p_expira, 'ate', novo_ate);
end $$;
revoke all on function public.aplicar_compra_loja(text, uuid, text, text, text, text, timestamptz, text, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.aplicar_compra_loja(text, uuid, text, text, text, text, timestamptz, text, boolean, text, text)
  to service_role;

-- Lembretes por e-mail e pela Equipa: não incomodar quem tem uma subscrição da loja que se renova sozinha.
create or replace function public.lembretes_email_pendentes()
 returns table(empresa_id uuid, email text, idioma text, marca text, assunto text, texto text, link text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare e perfis%rowtype; d int; m text;
begin
  for e in
    select p.* from perfis p
    where p.type = 'empresa' and coalesce(p.role, 'user') not in ('admin', 'equipa') and not coalesce(p.bloqueado, false)
      and coalesce(p.email, '') like '%_@_%' and p.assinatura_ate is not null
      and dia_maputo(p.assinatura_ate) - hoje_maputo() in (5, 1, 0, -3)
      and not exists (select 1 from pagamentos g where g.empresa_id = p.id and g.estado = 'pendente')
      and not subscricao_loja_renova(p.id)
  loop
    d := dia_maputo(e.assinatura_ate) - hoje_maputo();
    m := 'email_mens_' || to_char(dia_maputo(e.assinatura_ate), 'YYYYMMDD') || '_' || d;
    if exists (select 1 from marcos x where x.user_id = e.id and x.tipo = m) then continue; end if;
    empresa_id := e.id; email := e.email; idioma := coalesce(e.idioma, 'pt'); marca := m;
    assunto := case when e.idioma = 'en' then
        case when d < 0 then 'Your Feira Comercial monthly plan has ended'
             when d = 0 then 'Your Feira Comercial monthly plan ends today'
             else 'Your Feira Comercial monthly plan ends in ' || d || case when d = 1 then ' day' else ' days' end end
      else
        case when d < 0 then 'A sua mensalidade da Feira Comercial terminou'
             when d = 0 then 'A sua mensalidade da Feira Comercial termina hoje'
             else 'A sua mensalidade da Feira Comercial termina em ' || d || case when d = 1 then ' dia' else ' dias' end end
      end;
    texto := texto_lembrete_mensalidade(e);
    link := link_pagamento(e.id);
    return next;
  end loop;
end $function$;

create or replace function public.admin_lembrar_mensalidades(p_estado text default 'em_atraso'::text)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  if not sou_admin() then raise exception 'só o administrador'; end if;
  if p_estado not in ('em_atraso', 'a_terminar') then raise exception 'Estado inválido.' using errcode = 'P0001'; end if;
  with alvo as (
    select e.* from perfis e
    where e.type = 'empresa' and coalesce(e.role, 'user') not in ('admin', 'equipa') and not coalesce(e.bloqueado, false)
      and not exists (select 1 from pagamentos p where p.empresa_id = e.id and p.estado = 'pendente')
      and case when p_estado = 'em_atraso' then e.assinatura_ate is null or e.assinatura_ate <= now()
               else e.assinatura_ate > now() and dia_maputo(e.assinatura_ate) - hoje_maputo() <= 5 end
      and not exists (select 1 from cobrancas_registo r where r.empresa_id = e.id and r.nota like 'Lembrete enviado%' and r.criado > now() - interval '3 days')
      and not subscricao_loja_renova(e.id)
  ), env as (
    insert into messages (sender_id, receiver_id, content, aviso)
    select 'a73d8f73-5b2c-4f03-9deb-17aa890287dd', p.id, texto_lembrete_app(p), 'mensalidade'
    from alvo a join perfis p on p.id = a.id
    returning receiver_id
  )
  insert into cobrancas_registo (empresa_id, por, nota)
  select receiver_id, auth.uid(), 'Lembrete enviado pela Equipa (mensagem automática)' from env;
  get diagnostics n = row_count;
  return n;
end $function$;
