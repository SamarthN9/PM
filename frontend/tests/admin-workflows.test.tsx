import { cleanup, render, screen } from '@testing-library/react';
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
      if (url.includes('/admin/flags?')) return jsonResponse({ flags: [] });
      if (url.endsWith('/admin/appeals')) return jsonResponse({ appeals: [] });
      if (url.endsWith('/admin/exams')) return jsonResponse({ exams: [] });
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
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByText('Exam attempts').nextElementSibling).toHaveTextContent('4');
    expect(screen.getByText(/New reviews and appeals will appear here/)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Audit trail' }));
    await user.click(await screen.findByRole('button', { name: 'Check the whole trail' }));
    expect(await screen.findByText('All 12 records match.')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Candidates' }));
    await user.type(await screen.findByLabelText('Full name'), 'New Candidate');
    await user.type(screen.getByLabelText('Email'), 'newcand@proctorx.local');
    await user.type(screen.getByLabelText('First password'), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: 'Add candidate' }));
    expect(
      await screen.findByText('New Candidate can now sign in with newcand@proctorx.local.')
    ).toBeInTheDocument();
  });

  it('displays admin-only scores on exam detail and supports human integrity flag & appeal review', async () => {
    let withAttempt = false;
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
            startTime: '2099-12-10T10:00:00.000Z',
            durationMinutes: 60,
            isPublished: false,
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
          attempts: !withAttempt ? [] : [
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
            reviewedBy: flagStatus === 'PENDING' ? null : { id: 'a1', email: 'a', name: 'Admin User' },
            appeal: {
              id: 'app-1',
              status: appealStatus,
              reason: 'System alert interrupted screen.',
              decision: appealStatus === 'RESOLVED' ? 'APPROVED' : null,
              decisionReason: appealStatus === 'RESOLVED' ? 'Verified benign alert.' : null,
              decidedAt: appealStatus === 'RESOLVED' ? '2026-12-10T10:30:00.000Z' : null
            }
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

    // A draft question can be changed before the exam starts
    await user.click(await screen.findByRole('button', { name: 'Change question 1' }));
    const prompt = screen.getAllByLabelText('Question')[0]!;
    await user.clear(prompt);
    await user.type(prompt, 'Updated HTTPS port?');
    await user.click(screen.getByRole('button', { name: 'Save question' }));
    expect(await screen.findByText('Question 1 saved.')).toBeInTheDocument();
    cleanup();

    // Once someone has started, marks are shown and editing is gone
    withAttempt = true;
    renderAdminAt('/admin/exams/ex-1');
    expect(await screen.findByText('5 of 5')).toBeInTheDocument();
    expect(screen.getByText(/can no longer be changed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change question 1' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Reviews' }));
    expect(await screen.findByText(/never decides that someone cheated/)).toBeInTheDocument();
    await user.click(await screen.findByRole('link', { name: 'Candidate One' }));
    expect(await screen.findByText('Clicked outside the exam window')).toBeInTheDocument();

    // No decision is preselected, so saving without choosing is refused
    expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a decision first.');
    await user.click(screen.getByLabelText('No problem found'));
    await user.type(screen.getByLabelText('Why?'), 'Benign blur confirmed.');
    await user.click(screen.getByRole('button', { name: 'Save decision' }));
    expect(await screen.findByText(/original record has not been changed/)).toBeInTheDocument();
    expect(screen.getByText(/ask a colleague to answer this appeal/)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Accept the appeal'));
    await user.type(screen.getByLabelText('What should we tell the candidate?'), 'Verified benign alert.');
    await user.click(screen.getByRole('button', { name: 'Send final answer' }));
    expect(await screen.findByText('Answer sent to the candidate.')).toBeInTheDocument();
    expect(screen.getByText(/This answer is final/)).toBeInTheDocument();
  });
});
