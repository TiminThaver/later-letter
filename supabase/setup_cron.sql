-- Run this once in the Supabase SQL editor after deploying the Edge Function.
-- Replace both placeholder values. Vault encrypts them at rest.
select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'later_letter_project_url');
select vault.create_secret('YOUR_RANDOM_DELIVERY_CRON_SECRET', 'later_letter_delivery_cron_secret');

select cron.schedule(
  'later-letter-delivery',
  '*/5 * * * *',
  $cron$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'later_letter_project_url') || '/functions/v1/deliver-letters',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'later_letter_delivery_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cron$
);

-- Verify the registration:
select jobid, jobname, schedule, active from cron.job where jobname = 'later-letter-delivery';
