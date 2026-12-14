import React, { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiClientError } from '../api/client';
import { AlertBanner } from '../components/AlertBanner';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailId = useId();
  const passwordId = useId();
  const emailErrId = useId();
  const passwordErrId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const validateEmail = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return 'Email address is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Enter a valid email address.';
    return null;
  };

  const validatePassword = (value: string): string | null => {
    if (!value) return 'Password is required.';
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    setSubmitError(null);

    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    setEmailError(eErr);
    setPasswordError(pErr);

    if (eErr) {
      emailRef.current?.focus();
      return;
    }
    if (pErr) {
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      navigate(user.role === 'ADMIN' ? '/admin' : '/candidate', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="card auth-card-boxed">
        <div className="auth-card-banner">
          <span className="spatial-eyebrow">Authorized Access</span>
          <h1>ProctorX Sign In</h1>
          <p className="auth-banner-sub">Candidate and administrator portal.</p>
        </div>

        <div className="auth-card-body">

        {sessionNotice && (
          <AlertBanner variant="warning" role="alert">
            {sessionNotice}
          </AlertBanner>
        )}

        {submitError && (
          <AlertBanner variant="error" role="alert">
            {submitError}
          </AlertBanner>
        )}

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor={emailId}>Email</label>
            <input
              ref={emailRef}
              id={emailId}
              name="email"
              type="email"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              aria-invalid={emailError ? 'true' : undefined}
              aria-describedby={emailError ? emailErrId : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              onBlur={() => {
                if (email) setEmailError(validateEmail(email));
              }}
            />
            {emailError && (
              <span id={emailErrId} className="field-error">
                {emailError}
              </span>
            )}
          </div>

          <div className="field">
            <label htmlFor={passwordId}>Password</label>
            <div className="password-row">
              <input
                ref={passwordRef}
                id={passwordId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                aria-invalid={passwordError ? 'true' : undefined}
                aria-describedby={passwordError ? passwordErrId : undefined}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                onBlur={() => {
                  if (password) setPasswordError(validatePassword(password));
                }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {passwordError && (
              <span id={passwordErrId} className="field-error">
                {passwordError}
              </span>
            )}
          </div>

          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
}
