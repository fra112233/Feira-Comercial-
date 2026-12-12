-- 080 — Filtro de palavras ofensivas (requisito 1.2 da App Store; boa prática na Google Play)
--
-- Recusa insultos e palavrões em tudo o que outras pessoas veem: publicações, comentários,
-- legendas de vídeos, títulos de Lives, anúncios, produtos, nome/bio do perfil, avaliações
-- e mensagens. A lista está na tabela palavras_proibidas: para acrescentar uma palavra,
--   insert into palavras_proibidas (palavra) values ('nova');
-- (escrever sem acentos e em minúsculas; a comparação ignora acentos, maiúsculas e trocas
-- simples como 0→o, 1→i, 3→e, 4→a, @→a, $→s).
-- Só se aplica a pedidos da app (utilizadores); a Equipa e o servidor não são afetados.

create table if not exists public.palavras_proibidas (
  palavra text primary key check (palavra = lower(palavra) and char_length(palavra) between 2 and 40)
);
alter table public.palavras_proibidas enable row level security;
revoke all on public.palavras_proibidas from anon, authenticated;

insert into public.palavras_proibidas (palavra) values
  -- português
  ('caralho'), ('caralhos'), ('foda'), ('fodas'), ('fode'), ('fodem'), ('foder'), ('fodido'), ('fodida'),
  ('fodidos'), ('fodidas'), ('fodase'), ('fodasse'), ('fdp'), ('vsf'), ('pqp'), ('tnc'), ('filhodaputa'),
  ('puta'), ('putas'), ('putaria'), ('cabrao'), ('cabroes'), ('cona'), ('conas'), ('buceta'), ('boceta'),
  ('xoxota'), ('xereca'), ('punheta'), ('punheteiro'), ('paneleiro'), ('paneleiros'),
  ('viado'), ('viados'), ('merda'), ('merdas'), ('cagalhao'), ('otario'),
  ('otaria'), ('vadia'), ('vagabunda'), ('piroca'),
  -- inglês
  ('fuck'), ('fucking'), ('fucker'), ('motherfucker'), ('shit'), ('bullshit'), ('bitch'), ('bitches'),
  ('cunt'), ('nigger'), ('nigga'), ('faggot'), ('whore'), ('slut'), ('asshole'), ('dick'),
  ('pussy'), ('bastard')
on conflict do nothing;

-- texto normalizado: minúsculas, sem acentos, com as trocas mais comuns de letras por números/símbolos
create or replace function public.normalizar_texto(t text)
returns text language sql immutable set search_path = public as $$
  select translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ013457@$',
    'aaaaaeeeeiiiiooooouuuucnoieastas');
$$;

-- devolve a primeira palavra proibida encontrada (ou null)
create or replace function public.palavra_ofensiva(t text)
returns text language sql stable security definer set search_path = public as $$
  select p.palavra from public.palavras_proibidas p
  where normalizar_texto(t) ~ ('(^|[^a-z0-9])' || p.palavra || '($|[^a-z0-9])')
  limit 1;
$$;
-- o formulário de registo (ainda sem sessão) usa-a para avisar antes de criar a conta
revoke all on function public.palavra_ofensiva(text) from public;
grant execute on function public.palavra_ofensiva(text) to anon, authenticated;

-- gatilho genérico: TG_ARGV = colunas de texto a verificar
create or replace function public.filtrar_ofensivo()
returns trigger language plpgsql set search_path = public as $$
declare col text; novo text; velho text; p text;
begin
  -- pedidos da app; e também a criação do perfil no registo (feita pelo servidor a partir do formulário)
  if current_user <> 'authenticated' and not (TG_TABLE_NAME = 'perfis' and TG_OP = 'INSERT') then return new; end if;
  foreach col in array TG_ARGV loop
    novo := to_jsonb(new) ->> col;
    if novo is null or novo = '' then continue; end if;
    if TG_OP = 'UPDATE' then
      velho := to_jsonb(old) ->> col;
      if velho is not distinct from novo then continue; end if;   -- só verifica o que mudou
    end if;
    p := palavra_ofensiva(novo);
    if p is not null then
      raise exception 'O texto tem uma palavra ofensiva ("%"). As regras da Feira Comercial não permitem insultos nem palavrões: reescreva, por favor.', p
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;

create trigger trg_filtro_ofensivo before insert or update on public.posts
  for each row execute function filtrar_ofensivo('content');
create trigger trg_filtro_ofensivo before insert or update on public.comments
  for each row execute function filtrar_ofensivo('content');
create trigger trg_filtro_ofensivo before insert or update on public.video_comments
  for each row execute function filtrar_ofensivo('content');
create trigger trg_filtro_ofensivo before insert or update on public.videos
  for each row execute function filtrar_ofensivo('caption');
create trigger trg_filtro_ofensivo before insert or update on public.lives
  for each row execute function filtrar_ofensivo('titulo');
create trigger trg_filtro_ofensivo before insert or update on public.vagas_anuncios
  for each row execute function filtrar_ofensivo('titulo', 'descricao');
create trigger trg_filtro_ofensivo before insert or update on public.produtos
  for each row execute function filtrar_ofensivo('nome', 'descricao');
create trigger trg_filtro_ofensivo before insert or update on public.perfis
  for each row execute function filtrar_ofensivo('full_name', 'bio');   -- o username é gerado a partir do e-mail
create trigger trg_filtro_ofensivo before insert or update on public.avaliacoes
  for each row execute function filtrar_ofensivo('comentario', 'resposta');
create trigger trg_filtro_ofensivo before insert on public.messages
  for each row execute function filtrar_ofensivo('content');
