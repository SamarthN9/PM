import Lenis from 'lenis';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AuditChainIcon,
  ClockIcon,
  LockIcon,
  ShieldCheckIcon
} from '../components/Icons';
import { SecurityCore3D, type SecurityStage } from '../components/SecurityCore3D';

interface StepSpec {
  id: SecurityStage;
  num: string;
  title: string;
  summary: string;
  guarantee: string;
}

const WORKFLOW_STEPS: StepSpec[] = [
  {
    id: 'vault',
    num: '01',
    title: 'Scheduled Exam Window',
    summary:
      'Administrators configure single-choice MCQs and assign candidates inside a fixed start and deadline window.',
    guarantee: 'No questions or options exist in browser storage before launch.'
  },
  {
    id: 'jit',
    num: '02',
    title: 'Just-in-Time Delivery',
    summary:
      'Questions stream strictly after the server validates candidate assignment and authorizes the active attempt.',
    guarantee: 'Protected API responses enforce Cache-Control: no-store.'
  },
  {
    id: 'review',
    num: '03',
    title: 'Human-Reviewed Integrity',
    summary:
      'Focus loss and tab switches are logged deterministically. Threshold flags open a review queue and appeal channel.',
    guarantee: 'Flags never automatically accuse or disqualify a candidate.'
  },
  {
    id: 'audit',
    num: '04',
    title: 'Tamper-Evident Audit Chain',
    summary:
      'Every login, attempt, submission, and review appends to a sequential cryptographic hash chain verifiable by admins.',
    guarantee: 'Any modification or sequence gap is detected on verification.'
  }
];

export function LandingPage() {
  const [activeStage, setActiveStage] = useState<SecurityStage>('vault');
  const stepRefs = useRef<Record<SecurityStage, HTMLElement | null>>({
    vault: null,
    jit: null,
    review: null,
    audit: null
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof window === 'undefined') {
      return;
    }

    let lenis: Lenis | null = null;
    let rafId = 0;

    try {
      lenis = new Lenis({
        duration: 1.05,
        smoothWheel: true
      });

      const onRaf = (time: number) => {
        lenis?.raf(time);
        rafId = window.requestAnimationFrame(onRaf);
      };
      rafId = window.requestAnimationFrame(onRaf);
    } catch {
      return;
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis?.destroy();
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const stage = entry.target.getAttribute('data-step-stage') as SecurityStage | null;
            if (stage) setActiveStage(stage);
          }
        }
      },
      { rootMargin: '-32% 0px -48% 0px', threshold: 0.25 }
    );

    for (const step of WORKFLOW_STEPS) {
      const node = stepRefs.current[step.id];
      if (node) observer.observe(node);
    }

    return () => observer.disconnect();
  }, []);

  const scrollToStep = (id: SecurityStage) => {
    setActiveStage(id);
    stepRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="landing-stack">
      {/* Bold Color-Blocked Neo-Brutalist Hero with Embedded 3D Viewport */}
      <section className="landing-hero" aria-labelledby="landing-hero-heading">
        <div className="landing-hero-copy">
          <span className="spatial-eyebrow">Remote Examination Platform</span>
          <h1 id="landing-hero-heading">
            Questions Stay Sealed Until Start. Decisions Stay Human.
          </h1>
          <p className="landing-lead">
            ProctorX streams questions just-in-time on server authority, isolates answer keys from
            candidates, logs deterministic browser events with appeals, and seals actions in a
            tamper-evident audit chain.
          </p>
          <div className="btn-row">
            <Link to="/login" className="btn btn-cta-yellow">
              Sign In to Portal
            </Link>
            <a href="#how-it-works" className="btn btn-secondary">
              See How It Works
            </a>
          </div>
        </div>

        <div className="landing-hero-visual">
          <SecurityCore3D stage={activeStage} />
        </div>
      </section>

      {/* High-Contrast Color-Blocked Security Pillars */}
      <section className="landing-pillars" aria-label="Core security guarantees">
        <article className="pillar-card pillar-blue">
          <LockIcon size={22} />
          <h2>Zero Pre-Start Leak</h2>
          <p>MCQs remain server-side before the authorized start window.</p>
        </article>
        <article className="pillar-card pillar-yellow">
          <ClockIcon size={22} />
          <h2>Server Time Window</h2>
          <p>Deadlines and remaining seconds are computed on the server.</p>
        </article>
        <article className="pillar-card pillar-green">
          <ShieldCheckIcon size={22} />
          <h2>Appealable Review</h2>
          <p>Integrity flags assist human review — never auto-disqualify.</p>
        </article>
        <article className="pillar-card pillar-ink">
          <AuditChainIcon size={22} />
          <h2>Hash-Linked Audit</h2>
          <p>Sequential SHA-256 verification detects tampering or gaps.</p>
        </article>
      </section>

      {/* Lenis Scroll-Driven Workflow Explanation + Sticky 3D Stage */}
      <section id="how-it-works" className="landing-workflow" aria-labelledby="how-heading">
        <div className="workflow-header">
          <span className="spatial-eyebrow">Step-by-Step Lifecycle</span>
          <h2 id="how-heading">How ProctorX Works</h2>
        </div>

        <div className="workflow-grid">
          <div className="workflow-steps">
            {WORKFLOW_STEPS.map((step) => {
              const isActive = activeStage === step.id;
              return (
                <article
                  key={step.id}
                  ref={(el) => {
                    stepRefs.current[step.id] = el;
                  }}
                  data-step-stage={step.id}
                  className={`workflow-step-card ${isActive ? 'is-active' : ''}`}
                >
                  <div className="workflow-step-top">
                    <span className="step-num">{step.num}</span>
                    <h3>{step.title}</h3>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => scrollToStep(step.id)}
                    >
                      {isActive ? 'Inspecting' : 'Focus 3D'}
                    </button>
                  </div>
                  <p>{step.summary}</p>
                  <p className="step-guarantee">{step.guarantee}</p>
                </article>
              );
            })}
          </div>

          <div className="workflow-sticky">
            <SecurityCore3D stage={activeStage} />
          </div>
        </div>
      </section>

      {/* Direct Portal CTA */}
      <section className="landing-bottom-cta">
        <div>
          <h2>Ready to begin or administer an exam?</h2>
          <p>Use your assigned candidate or administrator credentials to access ProctorX.</p>
        </div>
        <Link to="/login" className="btn btn-cta-yellow">
          Open Portal Sign In
        </Link>
      </section>
    </div>
  );
}
