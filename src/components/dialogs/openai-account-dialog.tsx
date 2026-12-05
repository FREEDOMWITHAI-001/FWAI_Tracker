'use client';

import { useState } from 'react';
import { Modal, Field, StatusSelect } from '@/components/ui';
import { api } from '@/lib/client';
import type { OpenAiAccount, Client } from '@/lib/types';

type Person = { name: string; phones: string[] };

const BLANK_PERSON: Person = { name: '', phones: [''] };

/** Stored contacts are one row per number; the form groups them by person name. */
function groupByPerson(initial?: OpenAiAccount): Person[] {
  const contacts = initial?.contacts ?? (initial?.phones ?? []).map((phone) => ({ name: initial?.alert_name ?? null, phone }));
  const byName = new Map<string, string[]>();
  for (const c of contacts) {
    const name = c.name ?? '';
    byName.set(name, [...(byName.get(name) ?? []), c.phone]);
  }
  const people = [...byName].map(([name, phones]) => ({ name, phones }));
  return people.length ? people : [BLANK_PERSON];
}

const smallBtn = { padding: '4px 10px', fontSize: 12 } as const;

// Client, project name, project API key, and one or more people to WhatsApp,
// each with a name and one or more numbers. No admin key, organization ID, OpenAI project ID, token
// allocation or threshold percentages — the check is "can this key make a
// request", which needs none of them. See migration 21.
export function OpenAiAccountDialog({
  initial,
  clients,
  onClose,
  onSaved,
}: {
  initial?: OpenAiAccount;
  clients: Client[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = !!initial;
  const [form, setForm] = useState({
    client_id: initial?.client_id ?? clients[0]?.id ?? '',
    name: initial?.name ?? '',
    api_key: '',
  });
  // Always at least one person so the primary number has somewhere to go.
  const [people, setPeople] = useState<Person[]>(() => groupByPerson(initial));
  const [daily, setDaily] = useState(initial?.daily_check_enabled ?? true);
  const hasKey = !!initial?.has_key;
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const updatePerson = (pi: number, fn: (p: Person) => Person) =>
    setPeople((list) => list.map((p, j) => (j === pi ? fn(p) : p)));
  const setName = (pi: number, name: string) => updatePerson(pi, (p) => ({ ...p, name }));
  const setPhone = (pi: number, i: number, v: string) =>
    updatePerson(pi, (p) => ({ ...p, phones: p.phones.map((x, j) => (j === i ? v : x)) }));
  const addPhone = (pi: number) => updatePerson(pi, (p) => ({ ...p, phones: [...p.phones, ''] }));
  const removePhone = (pi: number, i: number) =>
    updatePerson(pi, (p) => ({ ...p, phones: p.phones.filter((_, j) => j !== i) }));
  const addPerson = () => setPeople((list) => [...list, BLANK_PERSON]);
  const removePerson = (pi: number) => setPeople((list) => list.filter((_, j) => j !== pi));

  const save = async () => {
    if (!form.client_id) return setErr('Pick a client.');
    if (!form.name.trim()) return setErr('Project name is required.');
    // Required on create; on edit, blank means "keep the saved key".
    if (!editing && !form.api_key.trim()) return setErr('Enter the OpenAI project API key.');

    const cleaned = people.flatMap((p) =>
      p.phones.map((phone) => ({ name: p.name.trim() || null, phone: phone.trim() })).filter((c) => c.phone)
    );
    // Mirrors the server rule so the operator is told before the round trip. The
    // server also accepts a client-level number as the fallback; it will say so
    // if that applies.
    if (daily && !cleaned.length) {
      return setErr('Add at least one WhatsApp number, or switch automatic checking off.');
    }

    setBusy(true);
    setErr('');
    try {
      const body: Record<string, unknown> = {
        client_id: form.client_id,
        name: form.name.trim(),
        contacts: cleaned,
        daily_check_enabled: daily,
      };
      // Only send a key when one was typed, so "leave blank to keep" works —
      // the same rule the VM editor uses for .pem keys.
      if (form.api_key.trim()) body.api_key = form.api_key.trim();

      if (editing) await api.patch(`/api/openai-accounts/${initial!.id}`, body);
      else await api.post('/api/openai-accounts', body);
      onSaved();
      onClose();
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={editing ? 'Edit OpenAI project' : 'Add OpenAI project'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add account'}
          </button>
        </>
      }
    >
      {err && <div className="form-err">{err}</div>}

      <div className="field-row">
        <Field label="Client">
          <StatusSelect
            value={form.client_id}
            onChange={(v) => set('client_id', v)}
            options={clients.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field label="Project name">
          <input
            className="input"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="ABC Production"
            autoFocus
          />
        </Field>
      </div>

      <Field
        label={hasKey ? 'OpenAI project API key — saved; paste to replace' : 'OpenAI project API key'}
        hint="The project key (sk-proj-…) from the client's own OpenAI project. Encrypted before storage and never sent back to the browser. Used only server-side, for one minimal request that tests whether the project can still call the API."
      >
        <input
          className="input"
          type="password"
          autoComplete="off"
          value={form.api_key}
          onChange={(e) => set('api_key', e.target.value)}
          placeholder={hasKey ? `•••••• (${initial!.label ?? 'saved'})` : 'sk-proj-…'}
          style={{ fontFamily: 'IBM Plex Mono', fontSize: 12 }}
        />
      </Field>

      <Field
        label="WhatsApp contacts"
        hint="Everyone here is messaged over the existing AI Sensy setup as soon as this project runs out of credit, then reminded once a day at 18:00 IST until it is recharged. Use + to add another number for the same person. With country code, e.g. +91XXXXXXXXXX. Leave empty to fall back to the client's alert number."
      >
        <div style={{ display: 'grid', gap: 10 }}>
          {people.map((person, pi) => (
            <div key={pi} style={{ display: 'grid', gap: 6 }}>
              {person.phones.map((phone, i) => (
                <div key={i} style={{ display: 'flex', gap: 6 }}>
                  {i === 0 ? (
                    <input
                      className="input"
                      value={person.name}
                      onChange={(e) => setName(pi, e.target.value)}
                      placeholder="Name"
                      aria-label="Contact name"
                      style={{ flex: '0 0 38%' }}
                    />
                  ) : (
                    <div style={{ flex: '0 0 38%' }} />
                  )}
                  <input
                    className="input"
                    value={phone}
                    onChange={(e) => setPhone(pi, i, e.target.value)}
                    placeholder="+919999999999"
                    aria-label={`Mobile number for ${person.name || 'this contact'}`}
                    style={{ flex: 1 }}
                  />
                  {i === 0 ? (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => addPhone(pi)}
                      title="Add another number for this person"
                      aria-label="Add another number for this person"
                      style={{ ...smallBtn, fontSize: 16 }}
                    >
                      +
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => removePhone(pi, i)}
                      style={{ ...smallBtn, color: 'var(--red)' }}
                    >
                      Remove
                    </button>
                  )}
                  {/* The first person has no Remove: clearing it is how you empty
                      the list. */}
                  {i === 0 && pi > 0 && (
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => removePerson(pi)}
                      style={{ ...smallBtn, color: 'var(--red)' }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
          <div>
            <button className="btn btn-ghost" type="button" onClick={addPerson} style={{ ...smallBtn, fontSize: 12.5 }}>
              + Add another person
            </button>
          </div>
        </div>
      </Field>

      <Field
        label="Automatic checking"
        hint="When on, this project is checked automatically at 10:00, 13:00, 18:00 and 22:00 IST. When off, it is skipped by the automatic checks — you can still check it by hand with “Check now”."
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className={`switch ${daily ? 'on' : ''}`}
            onClick={() => setDaily((d) => !d)}
            aria-label="toggle automatic checking"
          >
            <i />
          </button>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{daily ? 'ON' : 'OFF'}</span>
        </div>
      </Field>
    </Modal>
  );
}
