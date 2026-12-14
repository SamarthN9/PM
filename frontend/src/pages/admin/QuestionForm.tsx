import React, { useId, useState } from 'react';
import { Field, Notice } from '../../components/ui';
import { optionLetter } from '../../lib/format';
import { errorText } from '../../lib/hooks';

export interface QuestionDraft {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  marks: number;
}

export function QuestionForm({
  initial,
  submitLabel,
  onSave,
  onCancel
}: {
  initial?: QuestionDraft;
  submitLabel: string;
  onSave: (draft: QuestionDraft) => Promise<void>;
  onCancel?: () => void;
}) {
  const name = useId();
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [options, setOptions] = useState(initial?.options ?? ['', '', '', '']);
  const [correct, setCorrect] = useState<number | null>(initial?.correctOptionIndex ?? null);
  const [marks, setMarks] = useState(String(initial?.marks ?? 1));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (correct === null || !options[correct]?.trim()) {
      setError('Mark which answer is correct by filling in its circle.');
      return;
    }
    // Blank rows are dropped, so the correct answer's position is worked out again afterwards.
    const filled = options.map((text, i) => ({ text: text.trim(), i })).filter((o) => o.text);
    if (filled.length < 2) {
      setError('Write at least two answers.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({
        prompt: prompt.trim(),
        options: filled.map((o) => o.text),
        correctOptionIndex: filled.findIndex((o) => o.i === correct),
        marks: Number(marks)
      });
      if (!initial) {
        setPrompt('');
        setOptions(['', '', '', '']);
        setCorrect(null);
      }
    } catch (err) {
      setError(errorText(err, 'The question was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Question">
        <textarea required minLength={3} maxLength={4000} rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </Field>
      <fieldset className="answers">
        <legend>Answers</legend>
        <p className="hint">Fill in the circle beside the correct one. Leave spare rows empty.</p>
        {options.map((text, i) => (
          <div key={i} className="answer-row">
            <label>
              <input
                type="radio"
                name={name}
                checked={correct === i}
                onChange={() => setCorrect(i)}
                aria-label={`Answer ${optionLetter(i)} is correct`}
              />
              <span className="bubble" aria-hidden="true">
                {optionLetter(i)}
              </span>
            </label>
            <input
              aria-label={`Answer ${optionLetter(i)}`}
              maxLength={1000}
              value={text}
              onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
            />
          </div>
        ))}
        {options.length < 10 && (
          <button type="button" className="link-button" onClick={() => setOptions([...options, ''])}>
            Add another answer
          </button>
        )}
      </fieldset>
      <Field label="Marks">
        <input className="input-short" type="number" required min={1} max={100} value={marks} onChange={(e) => setMarks(e.target.value)} />
      </Field>
      <div className="row">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
