-- 085: o resumo semanal ("Esta semana: N publicações novas… Veja o que perdeu") é um aviso promocional.
-- Passa a respeitar a escolha "Avisos de lojas" do sino: só vai a quem tem "Todos".
-- (Apple 4.5.4: avisos promocionais só com consentimento e com forma de os desligar dentro da app.)
create or replace function public.resumo_semanal()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  equipa constant uuid := 'a73d8f73-5b2c-4f03-9deb-17aa890287dd';
  semana text := to_char(now() at time zone 'Africa/Maputo', 'IYYY-IW');
  r record; t text; en boolean; partes text[]; n int := 0;
begin
  for r in
    with novas as (
      select x.user_id, x.oferta_ate is not null oferta, nullif(trim(a.province), '') province
        from posts x join perfis a on a.id = x.user_id
       where x.created_at > now() - interval '7 days' and coalesce(a.bloqueado, false) = false
    ), tot as (
      select count(*) pubs, count(*) filter (where oferta) ofertas from novas
    ), por_prov as (
      select province, count(*) n from novas where province is not null group by province
    ), minhas as (
      select user_id, count(*) pubs, count(*) filter (where oferta) ofertas from novas group by user_id
    )
    select p.id, p.idioma,
           tot.pubs - coalesce(m.pubs, 0) pubs,
           tot.ofertas - coalesce(m.ofertas, 0) ofertas,
           coalesce(pp.n, 0) - case when pp.n is not null then coalesce(m.pubs, 0) else 0 end perto
      from perfis p
      cross join tot
      left join minhas m on m.user_id = p.id
      left join por_prov pp on pp.province = nullif(trim(p.province), '')
     where coalesce(p.bloqueado, false) = false and p.role <> 'equipa'
       and coalesce(p.avisos_lojas, 'todos') = 'todos'
  loop
    if r.pubs <= 0 then continue; end if;
    insert into marcos (user_id, tipo) values (r.id, 'resumo_' || semana) on conflict do nothing;
    if not found then continue; end if;
    en := r.idioma = 'en';
    partes := array[r.pubs || case when en then (case when r.pubs = 1 then ' new post' else ' new posts' end)
                                        else (case when r.pubs = 1 then ' publicação nova' else ' publicações novas' end) end];
    if r.ofertas > 0 then partes := partes || (r.ofertas || case when en then (case when r.ofertas = 1 then ' offer ⚡' else ' offers ⚡' end)
                                                                   else (case when r.ofertas = 1 then ' oferta ⚡' else ' ofertas ⚡' end) end); end if;
    if r.perto > 0 then partes := partes || (r.perto || case when en then ' near you 📍' else ' perto de si 📍' end); end if;
    t := case when en then 'This week: ' else 'Esta semana: ' end || array_to_string(partes, ' · ')
         || case when en then '. See what you missed 👀' else '. Veja o que perdeu 👀' end;
    perform criar_notificacao(r.id, equipa, 'resumo_semanal', null, null, null, t);
    n := n + 1;
  end loop;
  return n;
end $function$;
