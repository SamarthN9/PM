import { act, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App';
import { AuthProvider } from '../src/context/AuthContext';
import { flapAngle, sample, settle, sheetTrack, SHEETS } from '../src/landing/poses';
import { guidesFor } from '../src/components/Guides';
import { useLeaveNotice } from '../src/lib/hooks';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Landing page', () => {
  it('tells the full story in text when 3D is not available', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    // Ask for reduced motion, so smooth scrolling (which jsdom cannot run) stays off.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).endsWith('/health') ? json({ serverTime: '2026-12-10T10:00:00.000Z' }) : json({}, 401)
    ));
    render(
      <AuthProvider>
        <MemoryRouter>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Nobody sees the paper');
    expect(screen.getByRole('heading', { name: /a person looks at it/ })).toBeInTheDocument();
    expect(screen.getByText(/Fewer than 2 in 100/)).toBeInTheDocument();
    expect(screen.getByText(/Fewer than 5 in 100/)).toBeInTheDocument();
    expect(await screen.findByText(/our server’s clock/)).toBeInTheDocument();
  });

  it('keeps every sheet sealed in the packet until the start-time stage', () => {
    for (let i = 0; i < SHEETS; i++) {
      for (const t of [0, 0.5, 1]) {
        const [x, y] = sample(sheetTrack(i), settle(t));
        expect([x, y]).toEqual([0, 0]);
        expect(flapAngle(settle(t))).toBeCloseTo(0);
      }
      expect(sample(sheetTrack(i), 4)[4]).toBeCloseTo(Math.PI); // turned over to its record side
    }
  });
});

describe('Guide videos', () => {
  it('shows every video with its written steps, and downloads nothing until one is played', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 401)));
    const { container } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/help']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    );
    expect(await screen.findByRole('heading', { name: 'For students' })).toBeInTheDocument();
    const all = [...guidesFor('CANDIDATE'), ...guidesFor('ADMIN')];
    const videos = [...container.querySelectorAll('video')];
    expect(videos).toHaveLength(all.length);
    for (const video of videos) {
      expect(video.getAttribute('src')).toMatch(/\.mp4/);
      expect(video.getAttribute('poster')).toMatch(/\.jpg/);
      expect(video).toHaveAttribute('preload', 'none');
    }
    expect(screen.getAllByRole('button', { name: /^Play: / })).toHaveLength(all.length);
    for (const step of all.flatMap((g) => g.steps)) expect(screen.getAllByText(step).length).toBeGreaterThan(0);
  });
});

describe('Noting that a candidate left the exam', () => {
  beforeEach(() => vi.useFakeTimers());

  it('counts one absence once, whichever browser events announce it', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)).eventType);
      return json({ recorded: true }, 201);
    }));
    const visibility = (value: string) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const { result, unmount } = renderHook(() => useLeaveNotice('att-1'));

    // Tab switch: the browser fires both events
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      visibility('hidden');
      await vi.advanceTimersByTimeAsync(5000);
      visibility('visible');
      window.dispatchEvent(new Event('focus'));
    });
    expect(sent).toEqual(['TAB_SWITCH', 'FOCUS_REGAIN']);
    expect(result.current.leftWindow).toBe(true);

    // Click into another window: only blur fires
    sent.length = 0;
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await vi.advanceTimersByTimeAsync(1000);
      window.dispatchEvent(new Event('focus'));
    });
    expect(sent).toEqual(['FOCUS_LOSS', 'FOCUS_REGAIN']);

    unmount();
    window.dispatchEvent(new Event('blur'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(2);
  });
});
