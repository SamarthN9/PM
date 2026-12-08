import { IntegrityEventType, Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { recordAndEvaluateIntegrityEvent } from '../src/services/integrity.service';
import { createTestUser, resetDatabase } from './helpers';

interface SyntheticScenario {
  label: 'HONEST' | 'CHEATING';
  category:
    | 'honest_clean'
    | 'honest_innocent_blur'
    | 'honest_legitimate_interruption_gt_threshold'
    | 'cheating_repeated_tab_switch'
    | 'cheating_unauthorized_resource'
    | 'cheating_physical_second_person_no_browser_event';
  browserObservable: boolean;
  events: IntegrityEventType[];
}

function buildLabeledSyntheticDataset(): SyntheticScenario[] {
  const scenarios: SyntheticScenario[] = [];

  // 40 honest scenarios with zero events
  for (let i = 0; i < 40; i++) {
    scenarios.push({
      label: 'HONEST',
      category: 'honest_clean',
      browserObservable: true,
      events: [IntegrityEventType.FOCUS_REGAIN]
    });
  }

  // 18 honest scenarios with 1-2 innocent focus/tab changes (below threshold 3)
  for (let i = 0; i < 18; i++) {
    scenarios.push({
      label: 'HONEST',
      category: 'honest_innocent_blur',
      browserObservable: true,
      events:
        i % 2 === 0
          ? [IntegrityEventType.FOCUS_LOSS, IntegrityEventType.FOCUS_REGAIN]
          : [IntegrityEventType.FOCUS_LOSS, IntegrityEventType.TAB_SWITCH]
    });
  }

  // 2 honest scenarios with >=3 repeated legitimate interruptions (demonstrates browser-rule FP edge case)
  for (let i = 0; i < 2; i++) {
    scenarios.push({
      label: 'HONEST',
      category: 'honest_legitimate_interruption_gt_threshold',
      browserObservable: true,
      events: [
        IntegrityEventType.FOCUS_LOSS,
        IntegrityEventType.FOCUS_REGAIN,
        IntegrityEventType.FOCUS_LOSS,
        IntegrityEventType.FOCUS_LOSS
      ]
    });
  }

  // 10 browser-observable cheating scenarios: repeated tab switches / focus losses (>=3)
  for (let i = 0; i < 10; i++) {
    scenarios.push({
      label: 'CHEATING',
      category: 'cheating_repeated_tab_switch',
      browserObservable: true,
      events: [
        IntegrityEventType.TAB_SWITCH,
        IntegrityEventType.FOCUS_LOSS,
        IntegrityEventType.TAB_SWITCH
      ]
    });
  }

  // 8 browser-observable cheating scenarios: unauthorized resource access (>=1)
  for (let i = 0; i < 8; i++) {
    scenarios.push({
      label: 'CHEATING',
      category: 'cheating_unauthorized_resource',
      browserObservable: true,
      events: [IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS]
    });
  }

  // 2 physical-room cheating scenarios (second person enters room without browser events)
  for (let i = 0; i < 2; i++) {
    scenarios.push({
      label: 'CHEATING',
      category: 'cheating_physical_second_person_no_browser_event',
      browserObservable: false,
      events: []
    });
  }

  return scenarios;
}

describe('Deterministic Rule Accuracy Evaluation Harness (Synthetic Dataset)', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('evaluates labeled synthetic scenarios and reports confusion matrix without falsely claiming real-world targets', async () => {
    const admin = await createTestUser({
      email: 'eval-admin@test.local',
      name: 'Eval Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });

    const exam = await prisma.examination.create({
      data: {
        title: 'Synthetic Accuracy Eval Exam',
        description: 'Evaluation run',
        startTime: new Date(Date.now() - 60_000),
        durationMinutes: 60,
        isPublished: true,
        createdById: admin.id
      }
    });

    const dataset = buildLabeledSyntheticDataset();
    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    let observableTp = 0;
    let observableFn = 0;
    let nonObservableTp = 0;
    let nonObservableFn = 0;

    for (let i = 0; i < dataset.length; i++) {
      const scenario = dataset[i]!;
      const cand = await prisma.user.create({
        data: {
          email: `eval-cand-${i}@test.local`,
          name: `Eval Cand ${i}`,
          passwordHash: 'synthetic-eval-hash-not-for-login',
          role: Role.CANDIDATE
        }
      });

      const attempt = await prisma.attempt.create({
        data: {
          examinationId: exam.id,
          candidateId: cand.id,
          expiresAt: new Date(Date.now() + 59 * 60_000)
        }
      });

      for (const eventType of scenario.events) {
        await recordAndEvaluateIntegrityEvent({
          attemptId: attempt.id,
          candidateId: cand.id,
          examinationId: exam.id,
          eventType
        });
      }

      const flagCount = await prisma.integrityFlag.count({
        where: { attemptId: attempt.id }
      });
      const flagged = flagCount > 0;

      if (scenario.label === 'CHEATING' && flagged) {
        tp++;
        if (scenario.browserObservable) observableTp++;
        else nonObservableTp++;
      } else if (scenario.label === 'HONEST' && flagged) {
        fp++;
      } else if (scenario.label === 'HONEST' && !flagged) {
        tn++;
      } else if (scenario.label === 'CHEATING' && !flagged) {
        fn++;
        if (scenario.browserObservable) observableFn++;
        else nonObservableFn++;
      }
    }

    const totalHonest = fp + tn;
    const totalCheating = tp + fn;
    const overallFpr = fp / totalHonest;
    const overallFnr = fn / totalCheating;
    const observableCheatingTotal = observableTp + observableFn;
    const observableFnr = observableFn / observableCheatingTotal;
    const nonObservableCheatingTotal = nonObservableTp + nonObservableFn;
    const nonObservableFnr = nonObservableFn / nonObservableCheatingTotal;

    // Overall dataset counts & metrics (includes unobservable physical-room cheating and >=3 interruption honest cases)
    expect(dataset.length).toBe(80);
    expect(totalHonest).toBe(60);
    expect(totalCheating).toBe(20);
    expect(tp).toBe(18);
    expect(fp).toBe(2);
    expect(tn).toBe(58);
    expect(fn).toBe(2);
    expect(overallFpr).toBeCloseTo(2 / 60, 4);
    expect(overallFnr).toBeCloseTo(2 / 20, 4);

    // 1. Browser-observable policy violation subset
    expect(observableCheatingTotal).toBe(18);
    expect(observableTp).toBe(18);
    expect(observableFn).toBe(0);
    expect(observableFnr).toBe(0);

    // 2. Non-browser-observable physical-room cheating subset (cannot be flagged by browser-only rules)
    expect(nonObservableCheatingTotal).toBe(2);
    expect(nonObservableTp).toBe(0);
    expect(nonObservableFn).toBe(2);
    expect(nonObservableFnr).toBe(1);
  });
});
