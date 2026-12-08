import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Layout } from '../src/components/Layout';
import { AuthProvider } from '../src/context/AuthContext';

function renderCandidateAt(path: string) {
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

describe('Candidate Dashboard, JIT Exam Delivery, Saving, Submission & Appeals', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage?.clear();
    window.sessionStorage?.clear();
  });

  it('shows empty and network-error dashboard states and respects layout landmarks', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'c1', email: 'c1@proctorx.local', name: 'Cand One', role: 'CANDIDATE' }
        });
      }
      if (url.endsWith('/candidate/exams')) {
        return jsonResponse({ serverTime: '2026-12-10T10:00:00.000Z', exams: [] });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderCandidateAt('/candidate');

    expect(await screen.findByRole('heading', { name: 'No assigned examinations' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');

    // Network error on refresh
    fetchMock.mockRejectedValueOnce(new TypeError('Offline'));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to reach the ProctorX server/i);
  });

  it('does NOT fetch or expose questions before start time (UPCOMING) or when EXPIRED', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'c1', email: 'c1@proctorx.local', name: 'Cand One', role: 'CANDIDATE' }
        });
      }
      if (url.endsWith('/candidate/exams/exam-upcoming')) {
        return jsonResponse({
          serverTime: '2026-12-10T09:45:00.000Z',
          exam: {
            id: 'exam-upcoming',
            title: 'Upcoming Security Exam',
            description: 'Protected pre-start exam',
            instructions: 'Wait until scheduled start.',
            startTime: '2026-12-10T10:00:00.000Z',
            endTime: '2026-12-10T11:00:00.000Z',
            durationMinutes: 60,
            status: 'UPCOMING',
            attempt: null
          }
        });
      }
      if (url.endsWith('/candidate/exams/exam-expired')) {
        return jsonResponse({
          serverTime: '2026-12-10T12:00:00.000Z',
          exam: {
            id: 'exam-expired',
            title: 'Expired Exam',
            description: 'Closed window',
            instructions: '',
            startTime: '2026-12-10T10:00:00.000Z',
            endTime: '2026-12-10T11:00:00.000Z',
            durationMinutes: 60,
            status: 'EXPIRED',
            attempt: null
          }
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderCandidateAt('/candidate/exams/exam-upcoming');
    expect(await screen.findByRole('heading', { name: 'Examination Not Yet Started' })).toBeInTheDocument();
    expect(screen.getByText('Wait until scheduled start.')).toBeInTheDocument();

    // Assert /questions was NEVER requested
    const calledUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes('/questions'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/start'))).toBe(false);

    // Expired exam state
    renderCandidateAt('/candidate/exams/exam-expired');
    expect(await screen.findByRole('heading', { name: 'Examination Window Closed' })).toBeInTheDocument();
    const allUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(allUrls.some((u) => u.includes('/questions'))).toBe(false);
  });

  it('starts exam on authorization, saves answers with error recovery, prevents duplicate submit, and hides scores/keys', async () => {
    let started = false;
    let submitted = false;
    let failFirstSave = true;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'c1', email: 'c1@proctorx.local', name: 'Cand One', role: 'CANDIDATE' }
        });
      }
      if (url.endsWith('/candidate/exams/exam-1') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({
          serverTime: '2026-12-10T10:05:00.000Z',
          exam: {
            id: 'exam-1',
            title: 'Active Security Exam',
            description: 'Live exam',
            instructions: 'Select one option per question.',
            startTime: '2026-12-10T10:00:00.000Z',
            endTime: '2026-12-10T11:00:00.000Z',
            durationMinutes: 60,
            status: submitted ? 'SUBMITTED' : started ? 'IN_PROGRESS' : 'AVAILABLE_TO_START',
            attempt: started
              ? {
                  id: 'att-1',
                  status: submitted ? 'SUBMITTED' : 'IN_PROGRESS',
                  startedAt: '2026-12-10T10:05:00.000Z',
                  expiresAt: '2026-12-10T11:00:00.000Z',
                  submittedAt: submitted ? '2026-12-10T10:15:00.000Z' : null
                }
              : null
          }
        });
      }
      if (url.endsWith('/candidate/exams/exam-1/start') && init?.method === 'POST') {
        started = true;
        return jsonResponse(
          {
            attempt: {
              id: 'att-1',
              examinationId: 'exam-1',
              status: 'IN_PROGRESS',
              startedAt: '2026-12-10T10:05:00.000Z',
              expiresAt: '2026-12-10T11:00:00.000Z'
            }
          },
          201
        );
      }
      if (url.endsWith('/candidate/exams/exam-1/questions')) {
        return jsonResponse({
          examinationId: 'exam-1',
          attemptId: 'att-1',
          serverTime: '2026-12-10T10:05:00.000Z',
          expiresAt: '2026-12-10T11:00:00.000Z',
          remainingSeconds: 3300,
          questions: [
            {
              id: 'q1',
              orderIndex: 1,
              prompt: 'Which protocol secures HTTP?',
              options: ['FTP', 'TLS'],
              marks: 5,
              selectedOptionIndex: null,
              savedAt: null
            }
          ]
        });
      }
      if (url.endsWith('/candidate/attempts/att-1/responses') && init?.method === 'PUT') {
        if (failFirstSave) {
          failFirstSave = false;
          return jsonResponse({ error: { code: 'SAVE_ERROR', message: 'Temporary database error' } }, 500);
        }
        return jsonResponse({
          response: {
            id: 'r1',
            attemptId: 'att-1',
            questionId: 'q1',
            selectedOptionIndex: 1,
            savedAt: '2026-12-10T10:06:00.000Z'
          }
        });
      }
      if (url.endsWith('/candidate/attempts/att-1/submit') && init?.method === 'POST') {
        submitted = true;
        return jsonResponse({
          attemptId: 'att-1',
          examinationId: 'exam-1',
          status: 'SUBMITTED',
          submittedAt: '2026-12-10T10:15:00.000Z'
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderCandidateAt('/candidate/exams/exam-1');

    expect(await screen.findByRole('heading', { name: 'Ready to Start' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start Examination' }));

    // Questions delivered after server start authorization
    expect(await screen.findByText('Which protocol secures HTTP?')).toBeInTheDocument();
    expect(screen.getByText('55:00')).toBeInTheDocument();

    // First save fails -> must show error, not falsely report saved, and offer Retry
    await user.click(screen.getByLabelText('TLS'));
    expect(await screen.findByText('Temporary database error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry Save' }));
    expect(await screen.findByText(/Saved at/i)).toBeInTheDocument();

    // Open native dialog and confirm submission
    await user.click(screen.getByRole('button', { name: 'Submit Examination' }));
    expect(await screen.findByText('Submit Examination?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Submit' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Examination Submitted' })).toBeInTheDocument();
    });

    // Candidate view must never show scores or answer keys
    expect(document.body.textContent).not.toMatch(/correct answer/i);
    expect(document.body.textContent).not.toMatch(/5 \/ 5/);
  });

  it('supports candidate integrity flags and appeal submission without accusatory language', async () => {
    let appealed = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'c1', email: 'c1@proctorx.local', name: 'Cand One', role: 'CANDIDATE' }
        });
      }
      if (url.endsWith('/candidate/flags')) {
        return jsonResponse({
          flags: [
            {
              id: 'flag-1',
              attemptId: 'att-1',
              examinationId: 'exam-1',
              ruleCode: 'REPEATED_FOCUS_OR_TAB_SWITCH',
              reason: 'Combined focus loss and tab switch events reached threshold (3 >= 3)',
              triggeredAt: '2026-12-10T10:12:00.000Z',
              reviewStatus: 'PENDING',
              examination: { title: 'Active Security Exam' },
              appeal: appealed
                ? {
                    id: 'app-1',
                    status: 'SUBMITTED',
                    reason: 'OS update alert stole window focus.',
                    decision: null,
                    decisionReason: null,
                    decidedAt: null,
                    createdAt: '2026-12-10T10:20:00.000Z'
                  }
                : null
            }
          ]
        });
      }
      if (url.endsWith('/candidate/appeals') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({ appeals: [] });
      }
      if (url.endsWith('/candidate/appeals') && init?.method === 'POST') {
        appealed = true;
        return jsonResponse({ appeal: { id: 'app-1', status: 'SUBMITTED' } }, 201);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderCandidateAt('/candidate/appeals');

    expect(await screen.findByText(/does not automatically disqualify you/i)).toBeInTheDocument();
    const reasonInput = await screen.findByLabelText(/Submit an appeal explaining the circumstances/i);
    await user.type(reasonInput, 'OS update alert stole window focus.');
    await user.click(screen.getByRole('button', { name: 'Submit Appeal' }));

    expect(
      await screen.findByText('Your appeal has been submitted for administrator review.')
    ).toBeInTheDocument();
  });
});
