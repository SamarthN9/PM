import React from 'react';
import { Link } from 'react-router-dom';
import type { AppealDecision, AppealStatus, AttemptStatus, CandidateExamStatus, FlagReviewStatus } from '../types/api';

export function Notice({
  tone = 'info',
  children,
  action
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}>
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Loading({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <p className="loading" role="status">
        {children}
      </p>
    </div>
  );
}

export function PageHead({
  title,
  intro,
  back,
  children
}: {
  title: string;
  intro?: React.ReactNode;
  back?: { to: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {back && (
          <Link to={back.to} className="back-link">
            <span aria-hidden="true">←</span> {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {intro && <p className="intro">{intro}</p>}
      </div>
      {children && <div className="row">{children}</div>}
    </header>
  );
}

export function Field({
  label,
  hint,
  error,
  children
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactElement<React.InputHTMLAttributes<HTMLElement>>;
}) {
  const id = React.useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
      )}
      {React.cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined
      })}
      {error && (
        <span id={`${id}-error`} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

type Status =
  | CandidateExamStatus
  | AttemptStatus
  | FlagReviewStatus
  | AppealStatus
  | AppealDecision
  | 'PUBLISHED'
  | 'DRAFT';

const STATUS: Record<Status, [label: string, tone: 'plain' | 'good' | 'wait' | 'bad']> = {
  UPCOMING: ['Not started yet', 'plain'],
  AVAILABLE_TO_START: ['Open now', 'good'],
  IN_PROGRESS: ['In progress', 'wait'],
  LOCKED: ['Exam locked', 'bad'],
  SUBMITTED: ['Finished', 'plain'],
  EXPIRED: ['Closed', 'plain'],
  INVALIDATED: ['Cancelled', 'bad'],
  PENDING: ['Waiting for review', 'wait'],
  CONFIRMED_VIOLATION: ['Rule broken', 'bad'],
  NO_VIOLATION: ['No problem found', 'good'],
  INCONCLUSIVE: ['Not enough evidence', 'plain'],
  UNDER_REVIEW: ['Appeal being read', 'wait'],
  RESOLVED: ['Appeal decided', 'plain'],
  APPROVED: ['Appeal accepted', 'good'],
  REJECTED: ['Appeal not accepted', 'bad'],
  PUBLISHED: ['Published', 'good'],
  DRAFT: ['Draft', 'plain']
};

export function StatusTag({ status, label }: { status: Status; label?: string }) {
  const [text, tone] = STATUS[status];
  return <span className={`tag tag-${tone}`}>{label ?? text}</span>;
}
