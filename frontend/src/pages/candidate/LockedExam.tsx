import { useCallback, useEffect, useState } from 'react';
import { candidateApi } from '../../api/proctorx';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Loading, Notice, PageHead } from '../../components/ui';
import { formatDuration } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';
import type { CandidateExamSummary } from '../../types/api';
import { FlagCase } from './FlagCase';

/** Shown while an exam is locked. It watches the server and gives way as soon as someone decides. */
export function LockedExam({ exam, onChange }: { exam: CandidateExamSummary; onChange: () => Promise<void> }) {
  const attempt = exam.attempt!;
  const load = useCallback(async () => {
    const { flags } = await candidateApi.listFlags();
    return flags.find((f) => f.attemptId === attempt.id && f.ruleCode === 'REPEATED_FOCUS_OR_TAB_SWITCH') ?? null;
  }, [attempt.id]);
  const { data: flag, error, reload } = useLiveData(load, 5_000);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [handInError, setHandInError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => void onChange(), 3_000);
    return () => window.clearInterval(timer);
  }, [onChange]);

  const handIn = async () => {
    setBusy(true);
    try {
      await candidateApi.submitAttempt(attempt.id);
    } catch (err) {
      setHandInError(errorText(err, 'Your exam was not handed in. Please try again.'));
    }
    setBusy(false);
    setConfirming(false);
    await onChange();
  };

  const left = (new Date(attempt.expiresAt).getTime() - new Date(attempt.lockedAt ?? attempt.expiresAt).getTime()) / 1000;

  return (
    <div className="page page-read">
      <PageHead title={exam.title} back={{ to: '/candidate', label: 'My exams' }} />
      <section className="callout callout-locked" role="alert">
        <h2>Your exam is locked</h2>
        <p>You left the exam page too many times.</p>
        <ul className="plain-list">
          <li>Your answers are saved.</li>
          <li>Your clock is stopped with {formatDuration(left)} left.</li>
          <li>{flag?.appeal ? 'Stay here. This page opens by itself when a person decides.' : 'Send an appeal below. A person will decide.'}</li>
        </ul>
      </section>
      {(error || handInError) && <Notice tone="error">{handInError ?? error}</Notice>}
      {flag ? <FlagCase flag={flag} onSent={reload} /> : !error && <Loading>Loading your appeal…</Loading>}
      <section>
        <button type="button" className="link-button" onClick={() => setConfirming(true)}>
          Hand in my saved answers instead
        </button>
      </section>
      <ConfirmDialog
        open={confirming}
        title="Hand in your exam?"
        confirmLabel="Yes, hand it in"
        cancelLabel="No, go back"
        busy={busy}
        onConfirm={() => void handIn()}
        onCancel={() => setConfirming(false)}
      >
        <p>You cannot continue this exam afterwards, even if your appeal is accepted.</p>
      </ConfirmDialog>
    </div>
  );
}
