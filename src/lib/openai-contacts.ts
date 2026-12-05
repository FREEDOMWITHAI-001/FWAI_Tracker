// WhatsApp recipients for an OpenAI project. Server-only.
//
// Shared by the create and edit routes so both reconcile a submitted list the
// same way — a project's recipients are edited in exactly two places and the
// rules (trim, de-duplicate, preserve the episode latch) must not drift between
// them.

import { exec, sql } from '@/lib/db';

/** One number and the person it belongs to. A person with two numbers is two of these. */
export interface Contact {
  name: string | null;
  phone: string;
}

/**
 * Clean a submitted list into what actually goes in the database. Accepts
 * `{ name, phone }` objects or bare phone strings (the older `phones` shape).
 *
 * De-duplication matters: the same number twice would mean the same person
 * receiving two identical WhatsApps for one incident, and the unique index would
 * reject the insert anyway. Order of first appearance is preserved so the
 * operator's "primary" number stays first in the UI.
 */
export function normaliseContacts(input: unknown): Contact[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const raw of input) {
    const isObj = raw && typeof raw === 'object';
    const phone = String((isObj ? (raw as any).phone : raw) ?? '').trim();
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const name = isObj ? String((raw as any).name ?? '').trim() : '';
    out.push({ name: name || null, phone });
  }
  return out;
}

/** A project's stored contacts, in the order added. */
export async function contactsFor(accountId: string): Promise<Contact[]> {
  return sql<Contact>(
    'select name, phone from openai_account_contacts where openai_account_id = $1 order by created_at asc',
    [accountId]
  );
}

/**
 * Make the stored recipients match `contacts` exactly.
 *
 * DELETE-THE-GONE, UPSERT-THE-REST, rather than delete-all-then-reinsert. A
 * number that survives an edit keeps its row and therefore its `alerted_at`, so
 * renaming a contact or adding a fourth number in the middle of a no-credit
 * episode does not re-message the three people who were already told. A number
 * that is removed loses its row, so no future alert can reach it.
 */
export async function replaceContacts(accountId: string, contacts: Contact[]): Promise<void> {
  const phones = contacts.map((c) => c.phone);
  await exec(
    'delete from openai_account_contacts where openai_account_id = $1 and not (phone = any($2::text[]))',
    [accountId, phones]
  );

  if (!contacts.length) return;
  // alerted_at defaults to NULL, so a number added during an ongoing episode
  // is messaged on the next check — which is the point of adding it.
  const values = contacts.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`).join(', ');
  await exec(
    `insert into openai_account_contacts (openai_account_id, phone, name) values ${values}
     on conflict (openai_account_id, phone) do update
       set name = excluded.name, updated_at = now()
       where openai_account_contacts.name is distinct from excluded.name`,
    [accountId, ...contacts.flatMap((c) => [c.phone, c.name])]
  );
}
