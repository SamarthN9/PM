import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveSpatialScene } from '../src/components/LiveSpatialScene';
import { SpatialHost } from '../src/components/SpatialHost';

describe('LiveSpatialScene and SpatialHost', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('renders cleanly with fallback mode when WebGL is unavailable in jsdom', () => {
    const { unmount } = render(<LiveSpatialScene />);
    const el = screen.getByTestId('live-spatial-scene');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el).toHaveAttribute('data-spatial-mode', 'fallback');
    expect(el).toHaveAttribute('data-motion-state', 'active');
    unmount();
  });

  it('reacts to prefers-reduced-motion changes via matchMedia event listener', () => {
    let matches = false;
    let listener: ((event: MediaQueryListEvent) => void) | null = null;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listener = cb;
      },
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia;

    render(<LiveSpatialScene />);
    const sceneEl = screen.getByTestId('live-spatial-scene');
    expect(sceneEl).toHaveAttribute('data-motion-state', 'active');

    matches = true;
    if (listener) {
      act(() => {
        (listener as (event: MediaQueryListEvent) => void)({ matches: true } as MediaQueryListEvent);
      });
    }
    expect(sceneEl).toHaveAttribute('data-motion-state', 'paused');
  });

  it('provides an accessible pause and play control for the 3D backdrop', () => {
    render(
      <SpatialHost>
        <main>Sample content</main>
      </SpatialHost>
    );

    const toggle = screen.getByTestId('toggle-3d-motion');
    const sceneEl = screen.getByTestId('live-spatial-scene');

    expect(toggle).toHaveTextContent('Pause 3D backdrop');
    expect(sceneEl).toHaveAttribute('data-motion-state', 'active');

    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent('Play 3D backdrop');
    expect(sceneEl).toHaveAttribute('data-motion-state', 'paused');
  });
});
