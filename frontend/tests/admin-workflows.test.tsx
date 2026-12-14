import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Layout } from '../src/components/Layout';
import { AuthProvider } from '../src/context/AuthContext';

function renderAdminAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Layout>
          <AppRoutes />
        </Layout>
      </MemoryRouter>
    </AuthProvider>
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Administrator Dashboard, Exam Management, Score View & Integrity Reviews', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays live dashboard metrics, audit verification, and candidate creation', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'a1', email: 'admin@proctorx.local', name: 'Admin User', role: 'ADMIN' }
        });
      }
      if (url.endsWith('/admin/dashboard')) {
        return jsonResponse({
          metrics: {
            totalExaminations: 2,
            totalAttempts: 4,
            totalIntegrityFlags: 1,
            totalAppeals: 1,
            noViolationFlagsCount: 0,
            resolvedAppealsCount: 0
          }
        });
      }
      if (url.endsWith('/admin/users') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({
          users: [
            {
              id: 'a1',
              email: 'admin@proctorx.local',
              name: 'Admin User',
              role: 'ADMIN',
              createdAt: '2026-12-09T00:00:00.000Z'
            }
          ]
        });
      }
      if (url.endsWith('/admin/users') && init?.method === 'POST') {
        return jsonResponse(
          {
            user: {
              id: 'c9',
              email: 'newcand@proctorx.local',
              name: 'New Candidate',
              role: 'CANDIDATE',
              createdAt: '2026-12-09T01:00:00.000Z'
            }
          },
          201
        );
      }
      if (url.includes('/audit/verify')) {
        return jsonResponse({ valid: true, checkedCount: 12 });
      }
      if (url.includes('/audit?')) {
        return jsonResponse({ total: 0, records: [] });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderAdminAt('/admin');

    expect(await screen.findByRole('heading', { name: 'Administration Dashboard' })).toBeInTheDocument();
    expect(await screen.findByText('Total Examinations')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Registered Accounts (1)' })).toHaveAttribute('tabIndex', '0');

    await user.click(screen.getByRole('button', { name: 'Verify Audit Chain' }));
    expect(await screen.findByText(/Verified 12 audit records/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Full name'), 'New Candidate');
    await user.type(screen.getByLabelText('Email'), 'newcand@proctorx.local');
    await user.type(screen.getByLabelText('Initial password'), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: 'Create Candidate' }));
    expect(await screen.findByText(/Created candidate account for newcand@proctorx.local/i)).toBeInTheDocument();
  });

  it('displays admin-only scores on exam detail and supports human integrity flag & appeal review', async () => {
    let flagStatus = 'PENDING';
    let appealStatus = 'SUBMITTED';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'a1', email: 'admin@proctorx.local', name: 'Admin User', role: 'ADMIN' }
        });
      }
      if (url.endsWith('/admin/exams/ex-1')) {
        return jsonResponse({
          exam: {
            id: 'ex-1',
            title: 'Network Security',
            description: 'Midterm',
            instructions: 'Be careful',
            startTime: '2026-12-10T10:00:00.000Z',
            durationMinutes: 60,
            isPublished: true,
            questions: [
              {
                id: 'q1',
                examinationId: 'ex-1',
                orderIndex: 1,
                prompt: 'Which port is HTTPS?',
                options: ['80', '443'],
                correctOptionIndex: 1,
                marks: 5
              }
            ],
            assignments: []
          }
        });
      }
      if (url.endsWith('/admin/exams/ex-1/attempts')) {
        return jsonResponse({
          attempts: [
            {
              id: 'att-1',
              examinationId: 'ex-1',
              candidateId: 'c1',
              status: 'SUBMITTED',
              startedAt: '2026-12-10T10:00:00.000Z',
              expiresAt: '2026-12-10T11:00:00.000Z',
              submittedAt: '2026-12-10T10:20:00.000Z',
              score: 5,
              maxScore: 5,
              candidate: { id: 'c1', email: 'c1@proctorx.local', name: 'Candidate One' },
              _count: { integrityEvents: 4, integrityFlags: 1 }
            }
          ]
        });
      }
      if (url.endsWith('/admin/exams/ex-1/questions/q1') && init?.method === 'PATCH') {
        return jsonResponse({
          question: {
            id: 'q1',
            examinationId: 'ex-1',
            orderIndex: 1,
            prompt: 'Updated HTTPS port?',
            options: ['80', '443'],
            correctOptionIndex: 1,
            marks: 5
          }
        });
      }
      if (url.endsWith('/admin/users')) {
        return jsonResponse({ users: [] });
      }
      if (url.endsWith('/admin/flags')) {
        return jsonResponse({
          flags: [
            {
              id: 'flag-1',
              attemptId: 'att-1',
              candidateId: 'c1',
              examinationId: 'ex-1',
              ruleCode: 'REPEATED_FOCUS_OR_TAB_SWITCH',
              reason: 'Combined focus loss and tab switch events reached threshold (3 >= 3)',
              eventCount: 3,
              triggeredAt: '2026-12-10T10:10:00.000Z',
              reviewStatus: flagStatus,
              reviewNotes: null,
              reviewedAt: null,
              candidate: { id: 'c1', email: 'c1@proctorx.local', name: 'Candidate One' },
              examination: { id: 'ex-1', title: 'Network Security', startTime: '2026-12-10T10:00:00.000Z' },
              attempt: { id: 'att-1', status: 'SUBMITTED', score: 5, maxScore: 5 },
              appeal: null
            }
          ]
        });
      }
      if (url.endsWith('/admin/flags/flag-1') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({
          flag: {
            id: 'flag-1',
            attemptId: 'att-1',
            candidateId: 'c1',
            examinationId: 'ex-1',
            ruleCode: 'REPEATED_FOCUS_OR_TAB_SWITCH',
            reason: 'Combined focus loss and tab switch events reached threshold (3 >= 3)',
            eventCount: 3,
            triggeredAt: '2026-12-10T10:10:00.000Z',
            reviewStatus: flagStatus,
            reviewNotes: null,
            reviewedAt: null,
            candidate: { id: 'c1', email: 'c1@proctorx.local', name: 'Candidate One' },
            examination: {
              id: 'ex-1',
              title: 'Network Security',
              startTime: '2026-12-10T10:00:00.000Z',
              durationMinutes: 60
            },
            attempt: {
              id: 'att-1',
              status: 'SUBMITTED',
              score: 5,
              maxScore: 5,
              integrityEvents: [
                { id: 'e1', eventType: 'FOCUS_LOSS', occurredAt: '2026-12-10T10:08:00.000Z', metadata: {} }
              ]
            },
            reviewedBy: null,
            appeal: null
          }
        });
      }
      if (url.endsWith('/admin/flags/flag-1/review') && init?.method === 'POST') {
        flagStatus = 'NO_VIOLATION';
        return jsonResponse({ flag: { id: 'flag-1', reviewStatus: 'NO_VIOLATION' } });
      }
      if (url.endsWith('/admin/appeals')) {
        return jsonResponse({
          appeals: [
            {
              id: 'app-1',
              integrityFlagId: 'flag-1',
              attemptId: 'att-1',
              reason: 'System alert interrupted screen.',
              status: appealStatus,
              decision: appealStatus === 'RESOLVED' ? 'APPROVED' : null,
              decisionReason: appealStatus === 'RESOLVED' ? 'Verified benign alert.' : null,
              decidedAt: appealStatus === 'RESOLVED' ? '2026-12-10T10:30:00.000Z' : null,
              createdAt: '2026-12-10T10:25:00.000Z',
              candidate: { id: 'c1', email: 'c1@proctorx.local', name: 'Candidate One' },
              integrityFlag: {
                id: 'flag-1',
                ruleCode: 'REPEATED_FOCUS_OR_TAB_SWITCH',
                reason: 'Combined focus loss and tab switch events reached threshold (3 >= 3)',
                reviewStatus: flagStatus,
                triggeredAt: '2026-12-10T10:10:00.000Z',
                examination: { id: 'ex-1', title: 'Network Security' }
              },
              attempt: { id: 'att-1', status: 'SUBMITTED', score: 5, maxScore: 5 }
            }
          ]
        });
      }
      if (url.endsWith('/admin/appeals/app-1/review') && init?.method === 'POST') {
        appealStatus = 'RESOLVED';
        return jsonResponse({ appeal: { id: 'app-1', status: 'RESOLVED', decision: 'APPROVED' } });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderAdminAt('/admin/exams/ex-1');
    expect(await screen.findByText('5 / 5')).toBeInTheDocument();
    expect(screen.getByText('Correct answer')).toBeInTheDocument();

    // Edit existing draft question inline
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const editPromptBox = screen.getByLabelText(/Edit prompt/i);
    await user.clear(editPromptBox);
    await user.type(editPromptBox, 'Updated HTTPS port?');
    await user.click(screen.getByRole('button', { name: 'Save Question' }));
    expect(await screen.findByText('Question updated.')).toBeInTheDocument();

    // Navigate via top nav to Integrity & Appeals
    await user.click(screen.getByRole('link', { name: 'Integrity & Appeals' }));
    expect(
      await screen.findByText(/Flags do not prove misconduct and never automatically disqualify/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Inspect Evidence & Review/i }));
    expect(await screen.findByText('FOCUS_LOSS')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Review reason / notes'), 'Benign blur confirmed.');
    await user.click(screen.getByRole('button', { name: 'Save Review Decision' }));
    expect(
      await screen.findByText(/Flag review decision recorded. Original event history remains preserved/i)
    ).toBeInTheDocument();

    // Switch to Appeals tab and resolve appeal
    await user.click(screen.getByRole('tab', { name: /Candidate Appeals/i }));
    await user.type(screen.getByLabelText('Decision reason'), 'Verified benign alert.');
    await user.click(screen.getByRole('button', { name: 'Resolve Appeal' }));
    expect(await screen.findByText(/Appeal resolved and decision recorded/i)).toBeInTheDocument();
  });
});
