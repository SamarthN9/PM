import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { Layout } from '../src/components/Layout';
import { SecurityCore3D } from '../src/components/SecurityCore3D';
import { AuthProvider } from '../src/context/AuthContext';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('LandingPage, Lenis Integration, and Embedded SecurityCore3D', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('renders embedded 3D core with fallback in jsdom, supports Play/Pause toggle, and reacts to prefers-reduced-motion', () => {
    let listener: ((e: MediaQueryListEvent) => void) | null = null;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: (_t: string, cb: (e: MediaQueryListEvent) => void) => {
        listener = cb;
      },
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia;

    render(<SecurityCore3D stage="jit" />);
    const core = screen.getByTestId('security-core-3d');
    const toggle = screen.getByTestId('toggle-3d-motion');

    expect(core).toHaveAttribute('data-stage', 'jit');
    expect(core).toHaveAttribute('data-render-mode', 'fallback');
    expect(core).toHaveAttribute('data-motion-state', 'active');

    fireEvent.click(toggle);
    expect(core).toHaveAttribute('data-motion-state', 'paused');
    expect(toggle).toHaveTextContent('Play 3D');

    fireEvent.click(toggle);
    expect(core).toHaveAttribute('data-motion-state', 'active');

    if (listener) {
      act(() => {
        (listener as (e: MediaQueryListEvent) => void)({ matches: true } as MediaQueryListEvent);
      });
    }
    expect(core).toHaveAttribute('data-motion-state', 'paused');
  });

  it('renders the Landing Page at / for signed-out users with embedded 3D stages and sign-in navigation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/auth/me')) {
          return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Not signed in' } }, 401);
        }
        return jsonResponse({}, 404);
      })
    );

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <Layout>
            <AppRoutes />
          </Layout>
        </MemoryRouter>
      </AuthProvider>
    );

    expect(
      await screen.findByRole('heading', {
        name: /Questions Stay Sealed Until Start/i
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How ProctorX Works' })).toBeInTheDocument();
    expect(screen.getAllByTestId('security-core-3d').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: 'Sign In to Portal' })).toHaveAttribute('href', '/login');
  });
});
