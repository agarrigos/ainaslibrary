-- Añade "Saciar a la bestia" (Tamara Molina) a la biblioteca de la usuaria "aina".
-- Datos de Google Books (ISBN 9791388108372).
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede repetir sin duplicar.

do $$
declare
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = 'aina@ainaslibrary.invalid';
  if uid is null then
    raise exception 'No hay ninguna usuaria "aina"';
  end if;

  if exists (select 1 from public.books where user_id = uid and lower(title) = 'saciar a la bestia') then
    raise notice 'Ya lo tenía, no se ha añadido otra vez';
    return;
  end if;

  insert into public.books (user_id, title, author, status, owned, cover_url, total_pages, series, series_number)
  values (
    uid,
    'Saciar a la bestia',
    'Tamara Molina',
    'pending',
    true,
    'https://books.google.com/books/content?id=SrbkEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api',
    452,
    'Saciar a la bestia',
    1
  );
  raise notice 'Añadido';
end $$;
