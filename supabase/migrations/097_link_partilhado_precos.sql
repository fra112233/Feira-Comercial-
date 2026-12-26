-- 097: o link partilhado (/p/<id>) também recebe o nome, o preço e o "vendido" de cada foto.
-- As regras de quem pode ver ficam iguais (só publicações públicas de empresas visíveis).
create or replace function public.publicacao_publica(pid bigint)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'id', x.id, 'texto', left(x.content, 1000), 'criado', x.created_at,
    'media', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('url', m->>'url', 'tipo', coalesce(m->>'type', 'image'),
                                          'nome', left(m->>'nome', 80), 'preco', m->'preco', 'vendido', m->'vendido')))
                         from jsonb_array_elements(case when jsonb_typeof(x.media) = 'array' then x.media else '[]'::jsonb end) m
                        where (m->>'url') like 'https://%'),
                      case when x.image_url like 'https://%' then jsonb_build_array(jsonb_build_object('url', x.image_url, 'tipo', 'image')) else '[]'::jsonb end),
    'oferta', case when x.oferta_ate > now() then jsonb_build_object('preco', x.oferta_preco, 'antes', x.oferta_preco_antigo, 'ate', x.oferta_ate) end,
    'empresa', jsonb_build_object('id', p.id, 'nome', p.full_name, 'logo', p.avatar_url, 'verificada', p.verificada_em is not null))
  from posts x join perfis p on p.id = x.user_id
  where x.id = pid
    and not coalesce(x.oculto, false)
    and coalesce(x.privacidade, 'publico') = 'publico'
    and p.type = 'empresa'
    and coalesce(p.bloqueado, false) = false
    and coalesce(p.visibility, 'publico') = 'publico';
$$;
