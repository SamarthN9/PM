import { useEffect, useState } from 'react';
import { demoApi, type DemoAccount } from '../api/proctorx';
import { errorText } from '../lib/hooks';
import { Notice } from './ui';

/** Demo accounts, or null where the server has no demo tools, as in production. */
export function useDemo(): DemoAccount[] | null {
  const [accounts, setAccounts] = useState<DemoAccount[] | null>(null);
  useEffect(() => {
    let live = true;
    demoApi.info().then(
      (res) => live && setAccounts(res.accounts ?? null),
      () => undefined
    );
    return () => {
      live = false;
    };
  }, []);
  return accounts;
}

const STARTS: Array<[number, string]> = [
  [5, '5 sec'],
  [15, '15 sec'],
  [30, '30 sec'],
  [60, '1 min']
];
const LASTS: Array<[number, string]> = [
  [1, '1 min'],
  [5, '5 min'],
  [15, '15 min']
];

function Choice({
  legend,
  options,
  value,
  onChange
}: {
  legend: string;
  options: Array<[number, string]>;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div>
        {options.map(([option, label]) => (
          <label key={option}>
            <input type="radio" name={legend} checked={value === option} onChange={() => onChange(option)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SampleExam({ onLoaded }: { onLoaded: (examId: string) => void }) {
  const demo = useDemo();
  const [startsIn, setStartsIn] = useState(5);
  const [lasts, setLasts] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!demo) return null;

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const { exam } = await demoApi.loadExam(startsIn, lasts);
      onLoaded(exam.id);
    } catch (err) {
      setError(errorText(err, 'The sample exam was not loaded. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sample" aria-label="Sample exam">
      <h2>Sample exam</h2>
      <Choice legend="Starts in" options={STARTS} value={startsIn} onChange={setStartsIn} />
      <Choice legend="Lasts" options={LASTS} value={lasts} onChange={setLasts} />
      <button type="button" className="btn" disabled={busy} onClick={() => void load()}>
        {busy ? 'Loading…' : 'Load sample exam'}
      </button>
      {error && <Notice tone="error">{error}</Notice>}
    </section>
  );
}
