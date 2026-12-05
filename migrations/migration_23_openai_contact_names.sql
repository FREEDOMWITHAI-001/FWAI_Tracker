-- ============================================================================
-- FWAI Tracker — migration 23: a person's name on each OpenAI WhatsApp contact.
-- Run after migration 22. Idempotent.
--
-- Before this, a project had ONE contact name (openai_accounts.alert_name) for
-- however many numbers it held, so every recipient was greeted by the same
-- name. Now each number carries the name of the person it belongs to; one
-- person with two numbers is simply two rows with the same name.
-- ============================================================================

alter table public.openai_account_contacts
  add column if not exists name text;

-- Carry the old project-level name onto that project's numbers, then clear it
-- there so a re-run cannot overwrite a name an operator later edited. Projects
-- with NO numbers of their own keep alert_name: it still names the client's
-- fallback number.
update public.openai_account_contacts k
   set name = a.alert_name
  from public.openai_accounts a
 where a.id = k.openai_account_id
   and k.name is null
   and btrim(coalesce(a.alert_name, '')) <> '';

update public.openai_accounts a
   set alert_name = null
 where a.alert_name is not null
   and exists (select 1 from public.openai_account_contacts k where k.openai_account_id = a.id);
