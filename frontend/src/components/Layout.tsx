import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ShieldCheckIcon } from './Icons';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="app-header-inner">
          <Link
            to={user ? (user.role === 'ADMIN' ? '/admin' : '/candidate') : '/'}
            className="brand"
          >
            <span className="brand-badge">
              <ShieldCheckIcon size={17} />
            </span>
            <span>ProctorX</span>
            {user && <span className="role-pill">{user.role}</span>}
          </Link>

          {user && (
            <nav aria-label="Primary">
              <ul className="nav-list">
                {user.role === 'CANDIDATE' ? (
                  <>
                    <li>
                      <NavLink
                        to="/candidate"
                        end
                        className="nav-link"
                        aria-current={undefined}
                      >
                        My Examinations
                      </NavLink>
                    </li>
                    <li>
                      <NavLink to="/candidate/appeals" className="nav-link">
                        Integrity Flags &amp; Appeals
                      </NavLink>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <NavLink to="/admin" end className="nav-link">
                        Dashboard &amp; Users
                      </NavLink>
                    </li>
                    <li>
                      <NavLink to="/admin/exams" className="nav-link">
                        Examinations
                      </NavLink>
                    </li>
                    <li>
                      <NavLink to="/admin/reviews" className="nav-link">
                        Integrity &amp; Appeals
                      </NavLink>
                    </li>
                  </>
                )}
              </ul>
            </nav>
          )}

          {user ? (
            <div className="header-user">
              <span className="user-meta">{user.name}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          ) : (
            <div className="header-user">
              <NavLink to="/" end className="nav-link" aria-current={undefined}>
                Overview
              </NavLink>
              <Link to="/login" className="btn btn-cta-yellow btn-sm">
                Sign in
              </Link>
            </div>
          )}
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="main-container">
        {children}
      </main>
    </>
  );
}
