import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Layout } from '../src/components/Layout';
import { AuthProvider } from '../src/context/AuthContext';

function renderAt(initialPath: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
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

describe('Authentication, Form Validation & Role Route Separation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage?.clear();
    window.sessionStorage?.clear();
  });

  it('validates sign-in inputs, supports password visibility toggle, and handles network/credential errors safely', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Not signed in' } }, 401);
      }
      if (url.endsWith('/auth/login')) {
        return jsonResponse({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } }, 401);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderAt('/login');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    // Submit empty -> accessible validation message and focus
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText(/Enter your email address/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();

    const toggle = screen.getByRole('checkbox', { name: 'Show what I am typing' });
    const pwdInput = screen.getByLabelText('Password');
    expect(pwdInput).toHaveAttribute('type', 'password');
    await user.click(toggle);
    expect(pwdInput).toHaveAttribute('type', 'text');

    // Invalid credentials error from server
    await user.type(screen.getByLabelText('Email'), 'cand@proctorx.local');
    await user.type(pwdInput, 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');

    // Network failure
    fetchMock.mockRejectedValueOnce(new TypeError('Network down'));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to reach the ProctorX server/i);
  });

  it('enforces candidate vs admin screen separation and handles expired session (401)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({
          user: { id: 'u1', email: 'cand@proctorx.local', name: 'Candidate One', role: 'CANDIDATE' }
        });
      }
      if (url.endsWith('/candidate/exams')) {
        return jsonResponse({ error: { code: 'SESSION_INVALID', message: 'Session expired' } }, 401);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/admin');
    expect(await screen.findByRole('heading', { name: 'This page is not for your account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my home page' })).toHaveAttribute(
      'href',
      '/candidate'
    );

    // Navigating to /candidate triggers 401 on API -> clears session and redirects to /login with notice
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Go to my home page' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/session expired/i);
    expect(window.localStorage?.length ?? 0).toBe(0);
    expect(window.sessionStorage?.length ?? 0).toBe(0);
  });
});
