-- Deshace la 004: vuelve a dejar valid_features sin search_path fijo (como la dejó la 002).
begin;

alter function public.valid_features(jsonb) reset search_path;

commit;
