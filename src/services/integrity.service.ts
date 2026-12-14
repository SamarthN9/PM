import { IntegrityEventType, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { appendAuditRecordInTx } from './audit.service';
import { lockAttemptInTx } from './lock.service';

export const DEFAULT_RULE_CONFIG = {
  id: 'default',
  combinedFocusTabThreshold: 3,
  unauthorizedAccessThreshold: 1,
  description:
    'Deterministic Phase 1 rules: flag at >= 3 combined FOCUS_LOSS/TAB_SWITCH events or >= 1 UNAUTHORIZED_RESOURCE_ACCESS event. Leaving the page that often also locks the attempt until a person decides. Never auto-disqualify.'
};

export const RULE_CODES = {
  REPEATED_FOCUS_OR_TAB_SWITCH: 'REPEATED_FOCUS_OR_TAB_SWITCH',
  UNAUTHORIZED_RESOURCE_ACCESS: 'UNAUTHORIZED_RESOURCE_ACCESS'
} as const;

export async function ensureIntegrityRuleConfig(tx: Prisma.TransactionClient | typeof prisma = prisma) {
  return tx.integrityRuleConfig.upsert({
    where: { id: DEFAULT_RULE_CONFIG.id },
    update: {},
    create: DEFAULT_RULE_CONFIG
  });
}

export async function recordAndEvaluateIntegrityEvent(params: {
  attemptId: string;
  candidateId: string;
  examinationId: string;
  eventType: IntegrityEventType;
  clientEventId?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    return await prisma.$transaction(async (tx) => {
    const config = await ensureIntegrityRuleConfig(tx);

    if (params.clientEventId) {
      const existingEvent = await tx.integrityEvent.findUnique({
        where: {
          attemptId_clientEventId: {
            attemptId: params.attemptId,
            clientEventId: params.clientEventId
          }
        }
      });
      if (existingEvent) {
        return { event: existingEvent, createdFlags: [], deduplicated: true };
      }
    }

    const event = await tx.integrityEvent.create({
      data: {
        attemptId: params.attemptId,
        candidateId: params.candidateId,
        examinationId: params.examinationId,
        eventType: params.eventType,
        clientEventId: params.clientEventId ?? null,
        occurredAt: new Date(),
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue
      }
    });

    await appendAuditRecordInTx(tx, {
      eventType: 'INTEGRITY_EVENT_RECORDED',
      actorId: params.candidateId,
      relevantEntityIds: {
        attemptId: params.attemptId,
        examinationId: params.examinationId,
        candidateId: params.candidateId,
        integrityEventId: event.id
      },
      eventData: {
        eventType: event.eventType,
        occurredAt: event.occurredAt.toISOString()
      }
    });

    const createdFlags: string[] = [];

    if (
      params.eventType === IntegrityEventType.FOCUS_LOSS ||
      params.eventType === IntegrityEventType.TAB_SWITCH
    ) {
      const combinedCount = await tx.integrityEvent.count({
        where: {
          attemptId: params.attemptId,
          eventType: {
            in: [IntegrityEventType.FOCUS_LOSS, IntegrityEventType.TAB_SWITCH]
          }
        }
      });

      if (combinedCount >= config.combinedFocusTabThreshold) {
        const existingFlag = await tx.integrityFlag.findUnique({
          where: {
            attemptId_ruleCode: {
              attemptId: params.attemptId,
              ruleCode: RULE_CODES.REPEATED_FOCUS_OR_TAB_SWITCH
            }
          }
        });

        if (!existingFlag) {
          const flag = await tx.integrityFlag.create({
            data: {
              attemptId: params.attemptId,
              candidateId: params.candidateId,
              examinationId: params.examinationId,
              ruleCode: RULE_CODES.REPEATED_FOCUS_OR_TAB_SWITCH,
              reason: `Combined focus loss and tab switch events reached threshold (${combinedCount} >= ${config.combinedFocusTabThreshold})`,
              eventCount: combinedCount
            }
          });
          createdFlags.push(flag.id);

          await appendAuditRecordInTx(tx, {
            eventType: 'INTEGRITY_FLAG_CREATED',
            actorId: params.candidateId,
            relevantEntityIds: {
              attemptId: params.attemptId,
              examinationId: params.examinationId,
              candidateId: params.candidateId,
              integrityFlagId: flag.id
            },
            eventData: {
              ruleCode: flag.ruleCode,
              eventCount: flag.eventCount
            }
          });
          await lockAttemptInTx(tx, params.attemptId, flag.id);
        }
      }
    }

    if (params.eventType === IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS) {
      const unauthorizedCount = await tx.integrityEvent.count({
        where: {
          attemptId: params.attemptId,
          eventType: IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS
        }
      });

      if (unauthorizedCount >= config.unauthorizedAccessThreshold) {
        const existingFlag = await tx.integrityFlag.findUnique({
          where: {
            attemptId_ruleCode: {
              attemptId: params.attemptId,
              ruleCode: RULE_CODES.UNAUTHORIZED_RESOURCE_ACCESS
            }
          }
        });

        if (!existingFlag) {
          const flag = await tx.integrityFlag.create({
            data: {
              attemptId: params.attemptId,
              candidateId: params.candidateId,
              examinationId: params.examinationId,
              ruleCode: RULE_CODES.UNAUTHORIZED_RESOURCE_ACCESS,
              reason: `Unauthorized resource access events reached threshold (${unauthorizedCount} >= ${config.unauthorizedAccessThreshold})`,
              eventCount: unauthorizedCount
            }
          });
          createdFlags.push(flag.id);

          await appendAuditRecordInTx(tx, {
            eventType: 'INTEGRITY_FLAG_CREATED',
            actorId: params.candidateId,
            relevantEntityIds: {
              attemptId: params.attemptId,
              examinationId: params.examinationId,
              candidateId: params.candidateId,
              integrityFlagId: flag.id
            },
            eventData: {
              ruleCode: flag.ruleCode,
              eventCount: flag.eventCount
            }
          });
        }
      }
    }

    return { event, createdFlags, deduplicated: false };
    });
  } catch (err) {
    if (
      params.clientEventId &&
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      const existingEvent = await prisma.integrityEvent.findUnique({
        where: {
          attemptId_clientEventId: {
            attemptId: params.attemptId,
            clientEventId: params.clientEventId
          }
        }
      });
      if (existingEvent) {
        return { event: existingEvent, createdFlags: [], deduplicated: true };
      }
    }
    throw err;
  }
}
