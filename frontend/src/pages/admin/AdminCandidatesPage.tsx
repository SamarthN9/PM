import React, { useState } from 'react';
import { adminApi } from '../../api/proctorx';
import { Field, Loading, Notice, PageHead } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';

const EMPTY = { name: '', email: '', password: '' };

export function AdminCandidatesPage() {
  const { data, error, reload } = useLiveData(adminApi.listUsers, 30_000);
  const [form, setForm] = useState(EMPTY);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { user } = await adminApi.createCandidate({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password
      });
      setForm(EMPTY);
      setMessage({ tone: 'success', text: `${user.name} can now sign in with ${user.email}.` });
      await reload();
    } catch (err) {
      setMessage({ tone: 'error', text: errorText(err, 'The account was not created. Please try again.') });
    } finally {
      setBusy(false);
    }
  };

  if (!data && !error) return <Loading>Loading candidates…</Loading>;
  const candidates = (data?.users ?? []).filter((u) => u.role === 'CANDIDATE');
  const shown = candidates.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="page">
      <PageHead title="Candidates" intro="People who can sign in and take exams." />
      {error && <Notice tone="error">{error}</Notice>}

      <div className="two-col">
        <section>
          <h2>
            {candidates.length} {candidates.length === 1 ? 'candidate' : 'candidates'}
          </h2>
          {candidates.length > 0 && (
            <Field label="Find by name or email">
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
          )}
          {candidates.length > 0 && shown.length === 0 && <p>No candidate matches “{search}”.</p>}
          <ul className="list">
            {shown.map((u) => (
              <li key={u.id}>
                <div>
                  <strong>{u.name}</strong>
                  <span>{u.email}</span>
                </div>
                <span className="hint">Added {formatDateTime(u.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Add a candidate</h2>
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <form className="stack" onSubmit={create}>
            <Field label="Full name">
              <input
                required
                minLength={2}
                autoComplete="off"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                required
                autoComplete="off"
                autoCapitalize="none"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="First password" hint="At least 8 characters. Give it to the candidate privately.">
              <input
                required
                minLength={8}
                autoComplete="new-password"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Adding…' : 'Add candidate'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
