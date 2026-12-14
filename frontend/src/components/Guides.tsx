import { useRef, useState } from 'react';
import guides from '../guides/guides.json';

// Filmed from the real app by guides/record.ts. Nothing is downloaded until someone presses play.
const files = import.meta.glob<string>('../guides/*.{mp4,jpg}', { eager: true, query: '?url', import: 'default' });

export type Guide = (typeof guides)[number];

export const guidesFor = (role: string) => guides.filter((g) => g.role === role);

function pauseOthers(playing: HTMLVideoElement) {
  document.querySelectorAll('video').forEach((video) => video !== playing && video.pause());
}

export function GuideVideo({ guide, autoPlay = false }: { guide: Guide; autoPlay?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(autoPlay);
  return (
    <figure className="guide">
      <div className="guide-screen">
        <video
          ref={video}
          src={files[`../guides/${guide.id}.mp4`]}
          poster={files[`../guides/${guide.id}.jpg`]}
          width="1280"
          height="720"
          preload="none"
          controls={started}
          muted
          playsInline
          autoPlay={autoPlay}
          aria-label={`Video: ${guide.title}`}
          onPlay={(e) => pauseOthers(e.currentTarget)}
        />
        {!started && (
          <button
            type="button"
            aria-label={`Play: ${guide.title}`}
            onClick={() => {
              setStarted(true);
              void video.current?.play();
              video.current?.focus();
            }}
          >
            <svg width="28" height="32" viewBox="0 0 14 16" aria-hidden="true">
              <path d="M1 1v14l12-7z" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
      <figcaption>
        <strong>{guide.title}</strong>
        <span>{guide.seconds} seconds, no sound</span>
        <details>
          <summary>Read the steps</summary>
          <ol>
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      </figcaption>
    </figure>
  );
}

/** Opens one guide over the page it explains. */
export function WatchGuide({ id }: { id: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const guide = guides.find((g) => g.id === id);
  if (!guide) return null;

  return (
    <>
      <button
        type="button"
        className="btn btn-quiet"
        aria-label={`Watch how: ${guide.title}`}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal?.();
        }}
      >
        <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
          <path d="M1 1v14l12-7z" fill="currentColor" />
        </svg>
        Watch how
      </button>
      <dialog ref={dialog} className="dialog dialog-video" aria-label={guide.title} onClose={() => setOpen(false)}>
        {/* Present only while open, so closing the window also stops the video. */}
        {open && <GuideVideo guide={guide} autoPlay />}
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
