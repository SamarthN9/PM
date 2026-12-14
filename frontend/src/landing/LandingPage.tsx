import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { systemApi } from '../api/proctorx';
import { GuideVideo, guidesFor } from '../components/Guides';
import { useServerNow } from '../lib/hooks';
import { PacketScene } from './PacketScene';

const STEPS = [
  {
    title: 'Before the start, there is nothing to find',
    body: 'Open your exam early and you see only its name and a countdown. The questions are not in your browser.'
  },
  {
    title: 'At the start time, the paper is handed over',
    body: 'The server checks who you are and what time it is. Then it sends the questions.'
  },
  {
    title: 'If something looks odd, a person looks at it',
    body: 'Leave the page and you get a warning. At three, the exam pauses and a person decides. You can always appeal.'
  },
  {
    title: 'Every step is written down, and cannot be quietly changed',
    body: 'Each record is locked to the one before it. Change one, and the chain breaks there.'
  }
];

/** A row of 100 answer bubbles with the first few filled in. */
function OutOfHundred({ filled, children }: { filled: number; children: React.ReactNode }) {
  return (
    <figure className="hundred">
      <svg viewBox="0 0 400 160" aria-hidden="true">
        {Array.from({ length: 100 }, (_, i) => (
          <circle
            key={i}
            cx={10 + (i % 20) * 20}
            cy={16 + Math.floor(i / 20) * 32}
            r="7.5"
            className={i < filled ? 'filled' : ''}
          />
        ))}
      </svg>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

function ServerClock() {
  const [serverTime, setServerTime] = useState<string>();
  const now = useServerNow(serverTime);
  useEffect(() => {
    let live = true;
    systemApi.health().then(
      (res) => live && setServerTime(res.serverTime),
      () => undefined
    );
    return () => {
      live = false;
    };
  }, []);
  if (!serverTime) return null;
  return (
    <p className="server-clock">
      <time>{new Date(now).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
      <span>Exams run on our server’s clock, not yours.</span>
    </p>
  );
}

export function LandingPage() {
  const sections = useRef<Array<HTMLElement | null>>([]);
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  useEffect(() => {
    if (still) return;
    const lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.11 });
    return () => lenis.destroy();
  }, [still]);

  /** 0 at the opening section, 1 to 4 at the steps, and everything in between while scrolling. */
  const getStage = useCallback(() => {
    // On narrow screens the text sits below the picture, so its reading line is lower.
    const readingLine = window.innerHeight * (window.innerWidth < 900 ? 0.72 : 0.5);
    const middles = sections.current.map((el) => {
      const box = el?.getBoundingClientRect();
      return box ? box.top + box.height / 2 - readingLine : 0;
    });
    if (middles[0]! >= 0) return 0;
    const next = middles.findIndex((m) => m > 0);
    if (next === -1) return middles.length - 1;
    const [a, b] = [middles[next - 1]!, middles[next]!];
    return next - 1 + -a / (b - a);
  }, []);

  return (
    <div className="landing">
      <div className="story">
        <div className="story-stage">
          <PacketScene getStage={getStage} still={still} />
        </div>
        <div className="story-text">
          <section className="story-open" ref={(el) => void (sections.current[0] = el)}>
            <h1>Nobody sees the paper before the exam starts.</h1>
            <p className="lead">
              Online exams where the questions stay on the server until your start time.
            </p>
            <div className="row">
              <Link to="/login" className="btn btn-large">
                Sign in
              </Link>
              <a href="#how" className="btn btn-large btn-quiet">
                See how it works
              </a>
            </div>
            <ServerClock />
          </section>
          {STEPS.map((step, i) => (
            <section key={step.title} id={i === 0 ? 'how' : undefined} ref={(el) => void (sections.current[i + 1] = el)}>
              <h2>{step.title}</h2>
              <p className="lead">{step.body}</p>
            </section>
          ))}
        </div>
      </div>

      <section className="policy">
        <div className="wrap">
          <h2>We would rather miss a cheat than accuse an honest person.</h2>
          <p className="lead">
            A cheat can be found later. A false accusation cannot be taken back. So a flag never decides anything by itself.
          </p>
          <div className="hundreds">
            <OutOfHundred filled={2}>
              <strong>Fewer than 2 in 100</strong> honest candidates may be flagged by mistake.
            </OutOfHundred>
            <OutOfHundred filled={5}>
              <strong>Fewer than 5 in 100</strong> cheating attempts may be missed.
            </OutOfHundred>
          </div>
          <p>Our limits, to be met in a trial before real use.</p>
        </div>
      </section>

      <section className="wrap watch">
        <div>
          <h2>What we note</h2>
          <ul className="plain-list">
            <li>When you leave the exam page and come back</li>
            <li>Requests for a paper that is not open</li>
            <li>When you start and when you finish</li>
          </ul>
        </div>
        <div>
          <h2>What we never do</h2>
          <ul className="plain-list">
            <li>Use your camera or microphone</li>
            <li>Study your face, eyes or voice</li>
            <li>Fail anyone automatically</li>
          </ul>
        </div>
      </section>

      <section className="wrap landing-guides">
        <h2>See it in use</h2>
        <div className="guides">
          {guidesFor('CANDIDATE').map((guide) => (
            <GuideVideo key={guide.id} guide={guide} />
          ))}
        </div>
        <p>
          <Link to="/help">All videos, with guides for examiners</Link>
        </p>
      </section>

      <footer className="landing-foot">
        <div className="wrap">
          <div>
            <p className="foot-title">Have an exam coming up?</p>
          </div>
          <Link to="/login" className="btn btn-large">
            Sign in
          </Link>
        </div>
        <p className="wrap foot-note">ProctorX is a Software Engineering and Project Management case study.</p>
      </footer>
    </div>
  );
}
