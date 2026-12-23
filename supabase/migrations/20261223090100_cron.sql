-- Relances et rappels d'anniversaire : une fois par heure en soirée, l'API ne fait rien avant 18 h à Paris et
-- n'envoie jamais deux fois la même chose. Les passages suivants rattrapent un échec. Environ 210 appels par mois.
-- Ce trafic quotidien évite aussi que le projet gratuit soit mis en pause faute d'activité.
do $migration$
begin
  -- Le Postgres nu du dev et des tests n'a pas ces extensions : là, on déclenche les relances à la main.
  if not exists (select from pg_available_extensions where name = 'pg_cron')
    or not exists (select from pg_available_extensions where name = 'pg_net') then
    return;
  end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;

  perform cron.schedule('fap-relances', '5 16-22 * * *', $job$
    select net.http_post(
      url := 'https://ndhhurtgrjqolglqtowx.supabase.co/functions/v1/api/cron/reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'X-Fap-Cron', (select value from fap.app_settings where key = 'cron.secret')),
      timeout_milliseconds := 20000)
  $job$);
end $migration$;
