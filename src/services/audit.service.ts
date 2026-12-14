import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { computeSha256Canonical } from '../lib/crypto';

const AUDIT_LOCK_ID = 918273645;
const GENESIS_HASH = 'GENESIS';

export interface AuditWriteInput {
  eventType: string;
  actorId?: string | null;
  relevantEntityIds?: Record<string, string | null | undefined>;
  eventData?: Record<string, unknown>;
}

export interface AuditVerificationResult {
  valid: boolean;
  checkedCount: number;
  /** Hash of the newest record. Keep a copy elsewhere: it is what exposes removal of the latest records. */
  headHash?: string;
  brokenAtSequence?: number;
  brokenRecordId?: string;
  reason?: string;
}

function buildHashPayload(record: {
  id: string;
  sequence: number;
  timestamp: Date;
  eventType: string;
  actorId: string | null;
  relevantEntityIds: unknown;
  eventData: unknown;
  previousHash: string;
}) {
  return {
    id: record.id,
    sequence: record.sequence,
    timestamp: record.timestamp.toISOString(),
    eventType: record.eventType,
    actorId: record.actorId,
    relevantEntityIds: record.relevantEntityIds,
    eventData: record.eventData,
    previousHash: record.previousHash
  };
}

export async function appendAuditRecordInTx(
  tx: Prisma.TransactionClient,
  input: AuditWriteInput
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_ID})`;

  const last = await tx.auditRecord.findFirst({
    orderBy: { sequence: 'desc' },
    select: { sequence: true, currentHash: true }
  });

  const sequence = (last?.sequence ?? 0) + 1;
  const previousHash = last?.currentHash ?? GENESIS_HASH;
  const id = crypto.randomUUID();
  const timestamp = new Date();
  const relevantEntityIds = (input.relevantEntityIds ?? {}) as Prisma.InputJsonValue;
  const eventData = (input.eventData ?? {}) as Prisma.InputJsonValue;
  const actorId = input.actorId ?? null;

  const currentHash = computeSha256Canonical(
    buildHashPayload({
      id,
      sequence,
      timestamp,
      eventType: input.eventType,
      actorId,
      relevantEntityIds,
      eventData,
      previousHash
    })
  );

  return tx.auditRecord.create({
    data: {
      id,
      sequence,
      timestamp,
      eventType: input.eventType,
      actorId,
      relevantEntityIds,
      eventData,
      previousHash,
      currentHash
    }
  });
}

export async function recordAuditEvent(input: AuditWriteInput) {
  return prisma.$transaction((tx) => appendAuditRecordInTx(tx, input));
}

export async function verifyAuditChain(): Promise<AuditVerificationResult> {
  const records = await prisma.auditRecord.findMany({
    orderBy: { sequence: 'asc' }
  });

  let expectedSequence = 1;
  let expectedPreviousHash = GENESIS_HASH;

  for (const record of records) {
    if (record.sequence !== expectedSequence) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: record.sequence,
        brokenRecordId: record.id,
        reason: `Sequence gap or mismatch: expected ${expectedSequence}, got ${record.sequence}`
      };
    }

    if (record.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: record.sequence,
        brokenRecordId: record.id,
        reason: 'Previous hash link mismatch'
      };
    }

    const expectedCurrentHash = computeSha256Canonical(
      buildHashPayload({
        id: record.id,
        sequence: record.sequence,
        timestamp: record.timestamp,
        eventType: record.eventType,
        actorId: record.actorId,
        relevantEntityIds: record.relevantEntityIds,
        eventData: record.eventData,
        previousHash: record.previousHash
      })
    );

    if (record.currentHash !== expectedCurrentHash) {
      return {
        valid: false,
        checkedCount: expectedSequence - 1,
        brokenAtSequence: record.sequence,
        brokenRecordId: record.id,
        reason: 'Record content hash mismatch'
      };
    }

    expectedPreviousHash = record.currentHash;
    expectedSequence += 1;
  }

  return {
    valid: true,
    checkedCount: records.length,
    headHash: records.at(-1)?.currentHash
  };
}
