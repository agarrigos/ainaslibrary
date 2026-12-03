-- Libros que están en «Mi estantería» sin estado de lectura (ni pendientes, ni leyendo, ni leídos).
-- Ejecutar una vez en Supabase: SQL Editor > New query > pegar y "Run".

alter table public.books drop constraint if exists books_status_check;
alter table public.books add constraint books_status_check
  check (status in ('pending', 'reading', 'read', 'wishlist', 'shelf'));
