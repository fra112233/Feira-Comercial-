-- 096: nome e preço em cada foto da mesma publicação (posts.media: [{url,type,nome?,preco?,vendido?}]).
-- Verifica o que vem da app: nome curto e sem palavras ofensivas (como nos produtos), preço válido.
create or replace function public.validar_artigos()
returns trigger language plpgsql set search_path = public as $$
declare e jsonb; p text;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.media is null or jsonb_typeof(new.media) <> 'array' then return new; end if;
  if TG_OP = 'UPDATE' and new.media is not distinct from old.media then return new; end if;
  for e in select value from jsonb_array_elements(new.media) loop
    if jsonb_typeof(e) <> 'object' then continue; end if;
    if e ? 'nome' then
      if jsonb_typeof(e -> 'nome') <> 'string' or char_length(btrim(e ->> 'nome')) not between 1 and 80 then
        raise exception 'O nome do artigo deve ter até 80 letras.' using errcode = 'P0001';
      end if;
      p := palavra_ofensiva(e ->> 'nome');
      if p is not null then
        raise exception 'O texto tem uma palavra ofensiva ("%"). As regras da Feira Comercial não permitem insultos nem palavrões: reescreva, por favor.', p
          using errcode = 'P0001';
      end if;
    end if;
    if e ? 'preco' then
      if jsonb_typeof(e -> 'preco') <> 'number' then
        raise exception 'O preço do artigo não é válido.' using errcode = 'P0001';
      elsif (e ->> 'preco')::numeric not between 1 and 1000000000 then
        raise exception 'O preço do artigo não é válido.' using errcode = 'P0001';
      end if;
    end if;
    if e ? 'vendido' and jsonb_typeof(e -> 'vendido') <> 'boolean' then
      raise exception 'O estado do artigo não é válido.' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.validar_artigos() from public, anon, authenticated;

drop trigger if exists trg_validar_artigos on public.posts;
create trigger trg_validar_artigos before insert or update of media on public.posts
  for each row execute function public.validar_artigos();
