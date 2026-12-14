import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { systemApi } from '../api/proctorx';
import { useServerNow } from '../lib/hooks';
import { PacketScene } from './PacketScene';

const STEPS = [
  {
    title: 'Before the start, there is nothing to find',
    body: [
      'An older exam system sent the questions to people’s browsers fifteen minutes early. One candidate found them.',
      'Here, opening your exam early shows only its name, its start time and the instructions. Anyone who asks the server for the questions is refused, and the request is written down.'
    ]
  },
  {
    title: 'At the start time, the paper is handed over',
    body: [
      'When you press Start, the server checks who you are, that this is your exam, and that it is time. Only then does it send the questions, and it tells your browser not to keep a copy.',
      'Each answer is saved as you choose it.'
    ]
  },
  {
    title: 'If something looks odd, a person looks at it',
    body: [
      'Leaving the exam page once or twice is ignored. After three times, an examiner is asked to look at what happened.',
      'That is a question, not an accusation. No marks are taken away, and you can appeal and get a written answer.'
    ]
  },
  {
    title: 'Every step is written down, and cannot be quietly changed',
    body: [
      'Each record carries the fingerprint of the one before it. If someone alters a record later, the fingerprints stop matching at exactly that point.',
      'So if you challenge a decision, both sides are looking at the same facts.'
    ]
  }
];

const QUESTIONS = [
  [
    'What if someone walks into the room?',
    'Nothing happens. ProctorX does not use your camera or microphone. If you step away and come back, carry on.'
  ],
  [
    'What if I click outside the page by mistake?',
    'Come back to the exam and continue. One or two slips are ignored.'
  ],
  ['What if time runs out?', 'The answers you have already chosen are handed in and marked for you.'],
  [
    'What if I think a decision is wrong?',
    'Sign in, open “Reviews and appeals”, and tell us what happened. A person will read it and write back.'
  ]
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
      <span>This is our server’s clock. Exams start and end by it, not by the clock on your computer.</span>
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
              ProctorX runs certification exams online. The questions stay on our server until your start time. If
              anything looks unusual, a person checks it, and you get to answer.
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
              {step.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
        </div>
      </div>

      <section className="policy">
        <div className="wrap">
          <h2>We would rather miss a cheat than accuse an honest person.</h2>
          <p className="lead">
            Someone who cheats can still be found later. A false accusation falls on a person who did nothing wrong, in
            an exam their job may depend on. With 210,000 exams a year, wrongly flagging even 2 in 100 would mean 4,200
            people. So a flag never decides anything by itself.
          </p>
          <div className="hundreds">
            <OutOfHundred filled={2}>
              <strong>Fewer than 2 in 100</strong> honest candidates may be flagged by mistake.
            </OutOfHundred>
            <OutOfHundred filled={5}>
              <strong>Fewer than 5 in 100</strong> cheating attempts may be missed.
            </OutOfHundred>
          </div>
          <p>These are the limits the system has to meet in a trial before it is used for real exams.</p>
        </div>
      </section>

      <section className="wrap watch">
        <div>
          <h2>What we note</h2>
          <ul className="plain-list">
            <li>When you leave the exam page, and when you come back</li>
            <li>Requests for an exam paper that is not open to you</li>
            <li>When you start and when you finish</li>
          </ul>
        </div>
        <div>
          <h2>What we never do</h2>
          <ul className="plain-list">
            <li>Use your camera or microphone</li>
            <li>Study your face, eyes or voice</li>
            <li>Fail or remove anyone automatically</li>
          </ul>
        </div>
      </section>

      <section className="wrap asked">
        <h2>Questions people ask</h2>
        <dl>
          {QUESTIONS.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="landing-foot">
        <div className="wrap">
          <div>
            <p className="foot-title">Have an exam coming up?</p>
            <p>Your organiser will give you an email and password to sign in with.</p>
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
