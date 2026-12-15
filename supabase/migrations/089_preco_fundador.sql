-- 089: preço de fundador — as primeiras 50 empresas que pagarem ficam a pagar 100 MT por mês (em vez de 130)
-- durante 12 meses a contar da entrada. Sem selo público: a única marca de confiança continua a ser a coroa
-- (empresa verificada pela Equipa). Valores na tabela config: fundador_preco, fundador_vagas, fundador_meses.

insert into public.config (chave, valor) values ('fundador_preco', '100'), ('fundador_vagas', '50'), ('fundador_meses', '12')
on conflict (chave) do nothing;

create table if not exists public.fundadores (
  empresa_id uuid primary key references public.perfis(id) on delete cascade,
  desde      timestamptz not null default now(),
  ate        timestamptz not null
);
alter table public.fundadores enable row level security;
revoke all on public.fundadores from anon, authenticated;
-- sem políticas: só as funções abaixo leem e escrevem

-- quem já pagou antes de existir o programa entra primeiro (12 meses a contar de hoje)
insert into public.fundadores (empresa_id, desde, ate)
select g.empresa_id, min(g.confirmado_em), now() + interval '12 months'
  from public.pagamentos g join public.perfis p on p.id = g.empresa_id
 where g.estado = 'confirmado' and p.type = 'empresa' and coalesce(p.role, '') not in ('admin', 'equipa')
 group by g.empresa_id
on conflict do nothing;

-- estado do programa para uma empresa: 'ativo' (já é fundadora), 'elegivel' (ainda há vaga) ou null
create or replace function public.fundador_estado(p_empresa uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from fundadores f where f.empresa_id = p_empresa and f.ate > now()) then 'ativo'
    when exists (select 1 from fundadores f where f.empresa_id = p_empresa) then null           -- já foi; acabou
    when exists (select 1 from perfis p where p.id = p_empresa and p.type = 'empresa' and coalesce(p.role, '') not in ('admin', 'equipa'))
         and (select count(*) from fundadores) < coalesce((select nullif(valor, '')::int from config where chave = 'fundador_vagas'), 50)
      then 'elegivel'
  end;
$$;

-- preço de N meses para esta empresa (o menor entre o pacote normal e o preço de fundador)
create or replace function public.preco_mensalidade_empresa(p_empresa uuid, p_meses integer)
returns numeric language sql stable security definer set search_path = public as $$
  select case when public.fundador_estado(p_empresa) is not null
              then least(public.preco_mensalidade(p_meses),
                         coalesce((select nullif(valor, '')::numeric from config where chave = 'fundador_preco'), 100) * p_meses)
              else public.preco_mensalidade(p_meses) end;
$$;

revoke all on function public.fundador_estado(uuid) from public, anon, authenticated;
revoke all on function public.preco_mensalidade_empresa(uuid, integer) from public, anon, authenticated;

-- o pagamento novo usa o preço desta empresa
create or replace function public.preparar_pagamento()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if (select count(*) from public.pagamentos where empresa_id = new.empresa_id and estado = 'pendente') >= 3 then
    raise exception 'Já tem 3 pagamentos à espera de confirmação. Aguarde a confirmação da equipa.';
  end if;
  new.valor := public.preco_mensalidade_empresa(new.empresa_id, new.meses);
  new.codigo_transacao := upper(btrim(new.codigo_transacao));
  new.telefone := btrim(new.telefone);
  return new;
end $function$;

-- ao confirmar um pagamento feito com preço de fundador, a empresa fica fundadora (12 meses)
create or replace function public.registar_fundador()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if new.estado = 'confirmado' and old.estado is distinct from 'confirmado'
     and new.valor < public.preco_mensalidade(new.meses) then
    insert into fundadores (empresa_id, ate)
    values (new.empresa_id, now() + make_interval(months => coalesce((select nullif(valor, '')::int from config where chave = 'fundador_meses'), 12)))
    on conflict do nothing;
  end if;
  return null;
end $function$;
drop trigger if exists pagamentos_fundador on public.pagamentos;
create trigger pagamentos_fundador after update of estado on public.pagamentos
  for each row execute function public.registar_fundador();

-- o que a empresa vê na página Mensalidade
create or replace function public.meu_preco()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when p.type = 'empresa' then jsonb_build_object(
    'fundador', public.fundador_estado(p.id),
    'ate', (select f.ate from fundadores f where f.empresa_id = p.id),
    'vagas', greatest(coalesce((select nullif(valor, '')::int from config where chave = 'fundador_vagas'), 50) - (select count(*) from fundadores), 0),
    'precos', jsonb_build_object('1', public.preco_mensalidade_empresa(p.id, 1), '3', public.preco_mensalidade_empresa(p.id, 3),
                                 '6', public.preco_mensalidade_empresa(p.id, 6), '12', public.preco_mensalidade_empresa(p.id, 12)))
  end
  from perfis p where p.id = auth.uid();
$$;
revoke all on function public.meu_preco() from public, anon;
grant execute on function public.meu_preco() to authenticated;

-- link pessoal de pagamento: preços desta empresa
create or replace function public.pagamento_link_info(p_c text)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare l links_pagamento%rowtype; e perfis%rowtype; c jsonb; pend int;
begin
  if p_c is null or p_c !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into l from links_pagamento where token = p_c and expira > now();
  if not found then return null; end if;
  select * into e from perfis where id = l.empresa_id;
  if not found or e.type <> 'empresa' then return null; end if;
  select coalesce(jsonb_object_agg(chave, valor), '{}'::jsonb) into c from config
   where chave in ('banco_nome', 'banco_titular', 'banco_nib', 'mpesa_numero', 'mpesa_nome', 'emola_numero', 'emola_nome',
                   'mensalidade_valor', 'preco_3_meses', 'preco_6_meses', 'preco_12_meses');
  select count(*) into pend from pagamentos where empresa_id = e.id and estado = 'pendente';
  return jsonb_build_object(
    'empresa', e.full_name,
    'referencia', 'FC-' || upper(left(replace(e.id::text, '-', ''), 6)),
    'ate', e.assinatura_ate,
    'pendentes', pend,
    'idioma', coalesce(e.idioma, 'pt'),
    'expira', l.expira,
    'fundador', public.fundador_estado(e.id),
    'precos', jsonb_build_object('1', public.preco_mensalidade_empresa(e.id, 1), '3', public.preco_mensalidade_empresa(e.id, 3),
                                 '6', public.preco_mensalidade_empresa(e.id, 6), '12', public.preco_mensalidade_empresa(e.id, 12)),
    'config', c);
end $function$;

-- lembretes (e-mail, WhatsApp, app) e aviso de fim de período: o preço desta empresa
do $$
declare d text; f text;
begin
  foreach f in array array['public.texto_lembrete_mensalidade(perfis)', 'public.texto_lembrete_whatsapp(perfis)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position($x$coalesce(nullif((select valor from config where chave = 'mensalidade_valor'), ''), '100')$x$ in d) = 0 then
      raise exception 'não encontrei o preço em %', f;
    end if;
    d := replace(d, $x$coalesce(nullif((select valor from config where chave = 'mensalidade_valor'), ''), '100')$x$,
                    $x$(public.preco_mensalidade_empresa(e.id, 1))::int::text$x$);
    execute d;
  end loop;
  d := pg_get_functiondef('public.avisar_fim_periodo()'::regprocedure);
  if position($x$'Pague ' || coalesce(valor, '100') || ' MT$x$ in d) = 0 then raise exception 'não encontrei o preço em avisar_fim_periodo'; end if;
  d := replace(d, $x$'Pague ' || coalesce(valor, '100') || ' MT$x$, $x$'Pague ' || (public.preco_mensalidade_empresa(p.id, 1))::int::text || ' MT$x$);
  execute d;
end $$;
