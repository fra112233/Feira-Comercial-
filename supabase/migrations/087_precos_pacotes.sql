-- 087: mensalidade a 130 MT e pacotes com desconto (pagos sempre no site; nas apps não aparece nada).
--   1 mês 130 MT · 3 meses 370 MT (poupa 20) · 6 meses 720 MT (poupa 60) · 12 meses 1300 MT (2 meses grátis)
-- Os preços ficam na tabela config e podem ser mudados no painel. Pagamentos já pedidos mantêm o valor antigo.

insert into public.config (chave, valor) values
  ('mensalidade_valor', '130'), ('preco_3_meses', '370'), ('preco_6_meses', '720'), ('preco_12_meses', '1300')
on conflict (chave) do update set valor = excluded.valor;

-- preço de N meses: o do pacote, se existir; senão N × mensalidade
create or replace function public.preco_mensalidade(p_meses integer)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(valor, '')::numeric from config where chave = 'preco_' || p_meses || '_meses'),
    coalesce((select nullif(valor, '')::numeric from config where chave = 'mensalidade_valor'), 130) * p_meses);
$$;
revoke all on function public.preco_mensalidade(integer) from public, anon, authenticated;

create or replace function public.preparar_pagamento()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if (select count(*) from public.pagamentos where empresa_id = new.empresa_id and estado = 'pendente') >= 3 then
    raise exception 'Já tem 3 pagamentos à espera de confirmação. Aguarde a confirmação da equipa.';
  end if;
  new.valor := public.preco_mensalidade(new.meses);
  new.codigo_transacao := upper(btrim(new.codigo_transacao));
  new.telefone := btrim(new.telefone);
  return new;
end $function$;

-- o link pessoal de pagamento também mostra os preços dos pacotes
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
    'config', c);
end $function$;
