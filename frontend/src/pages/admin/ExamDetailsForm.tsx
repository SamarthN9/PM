import React, { useState } from 'react';
import { Field, Notice } from '../../components/ui';
import { toLocalInputValue } from '../../lib/format';
import { errorText } from '../../lib/hooks';

export interface ExamDetails {
  title: string;
  description: string;
  instructions: string;
  startTime: string;
  durationMinutes: number;
}

export function ExamDetailsForm({
  initial,
  submitLabel,
  onSave
}: {
  initial: ExamDetails;
  submitLabel: string;
  onSave: (details: ExamDetails) => Promise<void>;
}) {
  const [form, setForm] = useState({ ...initial, startTime: toLocalInputValue(new Date(initial.startTime)) });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof ExamDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        title: form.title.trim(),
        description: form.description.trim(),
        instructions: form.instructions.trim(),
        startTime: new Date(form.startTime).toISOString(),
        durationMinutes: Number(form.durationMinutes)
      });
    } catch (err) {
      setError(errorText(err, 'The exam was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Exam name">
        <input required minLength={3} maxLength={200} value={form.title} onChange={set('title')} />
      </Field>
      <Field label="Short description">
        <input required maxLength={2000} value={form.description} onChange={set('description')} />
      </Field>
      <div className="field-pair">
        <Field label="Start date and time">
          <input type="datetime-local" required value={form.startTime} onChange={set('startTime')} />
        </Field>
        <Field label="Length in minutes">
          <input type="number" required min={1} max={600} value={form.durationMinutes} onChange={set('durationMinutes')} />
        </Field>
      </div>
      <Field label="Instructions for candidates" hint="Candidates can read these before the exam starts. Do not put questions here.">
        <textarea rows={4} maxLength={5000} value={form.instructions} onChange={set('instructions')} />
      </Field>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
