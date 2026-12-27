-- 098: os lembretes dizem à empresa fundadora que tem um privilégio (100 MT em vez de 130).
-- Não muda preços nem vagas: só o texto dos avisos. Só para quem JÁ é fundadora ('ativo').
create or replace function public.nota_fundador(p_empresa uuid, p_en boolean default false, p_curta boolean default false)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when p_curta and v.idioma = 'en' then ''   -- o aviso push em inglês traduz a frase antiga, sem este acréscimo
      when p_curta then ' ⭐ Privilégio de fundador: ' || v.meu || ' MT em vez de ' || v.normal || ' MT por mês.'
      when p_en then chr(10) || chr(10) || '⭐ Founder benefit: your business pays only ' || v.meu || ' MT per month instead of ' || v.normal || ' MT, until ' || v.ate || '.'
      else chr(10) || chr(10) || '⭐ Privilégio de fundador: a sua empresa paga só ' || v.meu || ' MT por mês em vez de ' || v.normal || ' MT, até ' || v.ate || '.' end
    from (select public.preco_mensalidade_empresa(p_empresa, 1)::int meu, public.preco_mensalidade(1)::int normal,
                 to_char(f.ate at time zone 'Africa/Maputo', 'DD/MM/YYYY') ate, p.idioma
            from fundadores f join perfis p on p.id = f.empresa_id where f.empresa_id = p_empresa and f.ate > now()) v
    where v.meu < v.normal), '');
$$;
revoke all on function public.nota_fundador(uuid, boolean, boolean) from public, anon, authenticated;

do $$
declare d text; r record;
begin
  for r in select * from (values
    ('public.texto_lembrete_mensalidade(perfis)', $x$meios_pagamento_texto(true) || '.' ||$x$,  $x$meios_pagamento_texto(true) || '.' || public.nota_fundador(e.id, true) ||$x$),
    ('public.texto_lembrete_mensalidade(perfis)', $x$meios_pagamento_texto(false) || '.' ||$x$, $x$meios_pagamento_texto(false) || '.' || public.nota_fundador(e.id) ||$x$),
    ('public.texto_lembrete_whatsapp(perfis)', $x$dados_pagamento_texto(true) ||$x$,  $x$dados_pagamento_texto(true) || public.nota_fundador(e.id, true) ||$x$),
    ('public.texto_lembrete_whatsapp(perfis)', $x$dados_pagamento_texto(false) ||$x$, $x$dados_pagamento_texto(false) || public.nota_fundador(e.id) ||$x$),
    ('public.avisar_fim_periodo()', $x$' MT para continuar a mostrar a sua loja.')$x$, $x$' MT para continuar a mostrar a sua loja.' || public.nota_fundador(p.id, false, true))$x$)
  ) t(f, de, para) loop
    d := pg_get_functiondef(r.f::regprocedure);
    if position(r.de in d) = 0 then raise exception 'não encontrei o texto em %', r.f; end if;
    execute replace(d, r.de, r.para);
  end loop;
end $$;
