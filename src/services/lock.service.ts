import { AppealDecision, AttemptStatus, FlagReviewStatus, IntegrityEventType, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { appendAuditRecordInTx } from './audit.service';
import { scoreAttemptInTx } from './scoring.service';

/*
 * A locked exam is a pause and not a penalty. The saved answers and the remaining time are kept
 * until a person decides. The clock stops at `lockedAt` and runs on from there after unlocking.
 */

const LEAVING = [IntegrityEventType.FOCUS_LOSS, IntegrityEventType.TAB_SWITCH];
export const LEAVE_RULE = 'REPEATED_FOCUS_OR_TAB_SWITCH';

/** What the candidate is told about leaving the page. An exam can be locked only once. */
export async function getLeaveState(attemptId: string) {
  const [count, config, flag] = await Promise.all([
    prisma.integrityEvent.count({ where: { attemptId, eventType: { in: LEAVING } } }),
    prisma.integrityRuleConfig.findUnique({ where: { id: 'default' } }),
    prisma.integrityFlag.findUnique({ where: { attemptId_ruleCode: { attemptId, ruleCode: LEAVE_RULE } } })
  ]);
  return { count, limit: config?.combinedFocusTabThreshold ?? 3, reviewRequested: flag !== null };
}

const entities = (a: { id: string; examinationId: string; candidateId: string }) => ({
  attemptId: a.id,
  examinationId: a.examinationId,
  candidateId: a.candidateId
});

export async function lockAttemptInTx(tx: Prisma.TransactionClient, attemptId: string, integrityFlagId: string) {
  const lockedAt = new Date();
  const locked = await tx.attempt.updateMany({
    where: { id: attemptId, status: AttemptStatus.IN_PROGRESS },
    data: { status: AttemptStatus.LOCKED, lockedAt }
  });
  if (locked.count !== 1) return;
  const attempt = await tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
  await appendAuditRecordInTx(tx, {
    eventType: 'ATTEMPT_LOCKED',
    actorId: null,
    relevantEntityIds: { ...entities(attempt), integrityFlagId },
    eventData: {
      lockedAt: lockedAt.toISOString(),
      remainingSeconds: Math.max(0, Math.round((attempt.expiresAt.getTime() - lockedAt.getTime()) / 1000))
    }
  });
}

async function unlockAttemptInTx(tx: Prisma.TransactionClient, attemptId: string, actorId: string, reason: string) {
  const attempt = await tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
  if (attempt.status !== AttemptStatus.LOCKED || !attempt.lockedAt) return;
  const lostMs = Math.max(0, Date.now() - attempt.lockedAt.getTime());
  const expiresAt = new Date(attempt.expiresAt.getTime() + lostMs);
  const unlocked = await tx.attempt.updateMany({
    where: { id: attemptId, status: AttemptStatus.LOCKED },
    data: { status: AttemptStatus.IN_PROGRESS, lockedAt: null, expiresAt }
  });
  if (unlocked.count !== 1) return;
  await appendAuditRecordInTx(tx, {
    eventType: 'ATTEMPT_UNLOCKED',
    actorId,
    relevantEntityIds: entities(attempt),
    eventData: { reason, secondsReturned: Math.round(lostMs / 1000), expiresAt: expiresAt.toISOString() }
  });
}

async function handInLockedAttemptInTx(tx: Prisma.TransactionClient, attemptId: string, actorId: string) {
  const attempt = await tx.attempt.findUniqueOrThrow({ where: { id: attemptId } });
  if (attempt.status !== AttemptStatus.LOCKED) return;
  const { score, maxScore, responseCount } = await scoreAttemptInTx(tx, attempt);
  const submittedAt = new Date();
  const closed = await tx.attempt.updateMany({
    where: { id: attemptId, status: AttemptStatus.LOCKED },
    data: { status: AttemptStatus.SUBMITTED, submittedAt, score, maxScore }
  });
  if (closed.count !== 1) return;
  await appendAuditRecordInTx(tx, {
    eventType: 'ATTEMPT_SUBMITTED',
    actorId,
    relevantEntityIds: entities(attempt),
    eventData: { reason: 'APPEAL_REJECTED', submittedAt: submittedAt.toISOString(), responseCount }
  });
}

/** Doubt helps the candidate: only a confirmed violation keeps the exam locked, and an appeal is still open. */
export async function applyReviewToLockInTx(
  tx: Prisma.TransactionClient,
  flag: { attemptId: string; ruleCode: string; reviewStatus: FlagReviewStatus },
  actorId: string
) {
  if (flag.ruleCode !== LEAVE_RULE || flag.reviewStatus === FlagReviewStatus.CONFIRMED_VIOLATION) return;
  await unlockAttemptInTx(tx, flag.attemptId, actorId, `REVIEW_${flag.reviewStatus}`);
}

export async function applyAppealToLockInTx(
  tx: Prisma.TransactionClient,
  params: { attemptId: string; ruleCode: string; decision: AppealDecision },
  actorId: string
) {
  if (params.ruleCode !== LEAVE_RULE) return;
  if (params.decision === AppealDecision.APPROVED) {
    await unlockAttemptInTx(tx, params.attemptId, actorId, 'APPEAL_APPROVED');
  } else {
    await handInLockedAttemptInTx(tx, params.attemptId, actorId);
  }
}
