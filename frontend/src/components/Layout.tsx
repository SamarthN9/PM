import React, { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = {
  CANDIDATE: [
    ['/candidate', 'My exams'],
    ['/candidate/appeals', 'Reviews and appeals'],
    ['/help', 'Help']
  ],
  ADMIN: [
    ['/admin', 'Overview'],
    ['/admin/exams', 'Exams'],
    ['/admin/candidates', 'Candidates'],
    ['/admin/reviews', 'Reviews'],
    ['/admin/audit', 'Audit trail'],
    ['/help', 'Help']
  ]
} as const;

/** One filled answer bubble between two empty ones, as on a printed answer sheet. */
function Mark() {
  return (
    <svg width="46" height="16" viewBox="0 0 46 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="23" cy="8" r="7.5" fill="currentColor" />
      <circle cx="38" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // A new page starts at the top, and screen readers are told about it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.documentElement.scrollTop = 0;
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  const signOut = async () => {
    await logout().catch(() => undefined);
    navigate('/login');
  };

  return (
    <div className={user?.role === 'ADMIN' ? undefined : 'bold'}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="site-head">
        <div className="site-head-inner">
          <Link to="/" className="wordmark">
            <Mark />
            ProctorX
          </Link>
          {user ? (
            <>
              <nav aria-label="Main" className="site-nav">
                {NAV[user.role].map(([to, label]) => (
                  <NavLink key={to} to={to} end={to === '/admin' || to === '/candidate'}>
                    {label}
                  </NavLink>
                ))}
              </nav>
              <div className="site-user">
                <span>{user.name}</span>
                <button type="button" className="btn btn-quiet btn-small" onClick={() => void signOut()}>
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <nav aria-label="Main" className="site-nav">
              <NavLink to="/help">Help</NavLink>
              {pathname !== '/login' && (
                <Link to="/login" className="btn btn-small">
                  Sign in
                </Link>
              )}
            </nav>
          )}
        </div>
      </header>
      <main id="main-content" tabIndex={-1} ref={mainRef}>
        {children}
      </main>
    </div>
  );
}
