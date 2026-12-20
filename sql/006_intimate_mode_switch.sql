-- sport-track : le mode intime bascule tout l'agenda (activé : seulement les activités intimes,
-- dans la semaine, le mini-histogramme et la saisie ; coupé : seulement les autres).
-- Il part donc coupé, et les réglages existants repassent sur l'agenda normal. Déjà appliquée.
alter table public.st_settings alter column intimate_mode set default false;
update public.st_settings set intimate_mode = false, updated_at = now() where intimate_mode;
