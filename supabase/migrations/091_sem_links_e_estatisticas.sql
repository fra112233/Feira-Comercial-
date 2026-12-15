-- 091: (1) as mensagens automáticas da Equipa (boas-vindas e acompanhamento ao 3.º dia) deixam de levar
--      links: as pessoas aprendem que "a Feira nunca manda links" (ajuda contra burlas por link);
--      (2) "Clientes que escreveram" nas estatísticas não conta a conta oficial nem a equipa
--      (a mensagem de boas-vindas aparecia como "1 cliente novo").
do $$
declare d text; d2 text; f text;
begin
  foreach f in array array['public.boas_vindas()', 'public.acompanhamento_dia3()'] loop
    d := pg_get_functiondef(f::regprocedure);
    d2 := regexp_replace(d, '\|\| chr\(10\) \|\|\s*''🎬 Veja como[^'']*''', '', 'g');
    d2 := regexp_replace(d2, '''🎬 Veja como[^'']*'' \|\| chr\(10\) \|\|\s*', '', 'g');
    if d2 = d or d2 ~ 'https?://' then raise exception 'não consegui tirar o link de %', f; end if;
    execute d2;
  end loop;

  d := pg_get_functiondef('public.minhas_estatisticas'::regproc);
  d2 := replace(d, $x$'conversas', (select count(distinct sender_id) from messages where receiver_id = eu and created_at >= ini),$x$,
                   $x$'conversas', (select count(distinct m.sender_id) from messages m join perfis s on s.id = m.sender_id where m.receiver_id = eu and m.created_at >= ini and coalesce(s.role, 'user') not in ('admin', 'equipa')),$x$);
  d2 := replace(d2, $x$'conversas_ant', (select count(distinct sender_id) from messages where receiver_id = eu and created_at >= ant and created_at < ini),$x$,
                    $x$'conversas_ant', (select count(distinct m.sender_id) from messages m join perfis s on s.id = m.sender_id where m.receiver_id = eu and m.created_at >= ant and m.created_at < ini and coalesce(s.role, 'user') not in ('admin', 'equipa')),$x$);
  if d2 = d then raise exception 'não encontrei as conversas em minhas_estatisticas'; end if;
  execute d2;
end $$;
