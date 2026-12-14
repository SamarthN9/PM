import { useEffect, useRef } from 'react';
import type { LeaveState } from '../../types/api';

/** One box per time the candidate may leave, crossed out as they are used. */
export function Strikes({ leaving }: { leaving: LeaveState }) {
  return (
    <span className="strikes" role="img" aria-label={`Warnings: ${leaving.count} of ${leaving.limit}`}>
      {Array.from({ length: leaving.limit }, (_, i) => (
        <i key={i} className={i < leaving.count ? 'used' : ''} aria-hidden="true">
          {i < leaving.count ? '✕' : ''}
        </i>
      ))}
    </span>
  );
}

/** Opens the moment the candidate leaves, so it is the first thing they see on coming back. */
export function LeaveWarning({ open, leaving, onClose }: { open: boolean; leaving: LeaveState | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  const left = leaving && !leaving.reviewRequested ? leaving.limit - leaving.count : 0;
  return (
    <dialog ref={ref} className="dialog dialog-warning" aria-labelledby="leave-title" onClose={onClose}>
      {left > 0 && leaving ? (
        <>
          <Strikes leaving={leaving} />
          <h2 id="leave-title">{left === 1 ? 'Last warning' : `Warning ${leaving.count} of ${leaving.limit}`}</h2>
          <p>You left the exam page. This was noted.</p>
          <p>
            <strong>
              {left === 1 ? 'If you leave once more, your exam locks.' : `If you leave ${left} more times, your exam locks.`}
            </strong>
          </p>
        </>
      ) : (
        <>
          <h2 id="leave-title">You left the exam page</h2>
          <p>This was noted. Please stay here until you finish.</p>
        </>
      )}
      <button type="button" className="btn btn-large" onClick={onClose}>
        Back to my exam
      </button>
    </dialog>
  );
}
