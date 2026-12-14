import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Field, Notice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { errorText } from '../lib/hooks';

export function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    const next = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ? undefined
        : 'Enter your email address, for example name@example.com.',
      password: password ? undefined : 'Enter your password.'
    };
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();

    setBusy(true);
    try {
      const user = await login(email.trim(), password);
      navigate(user.role === 'ADMIN' ? '/admin' : '/candidate', { replace: true });
    } catch (err) {
      setErrors({ form: errorText(err, 'We could not sign you in. Please try again.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page page-narrow">
      <h1>Sign in</h1>
      <p className="intro">Use the email and password your exam organiser gave you.</p>

      {sessionNotice && <Notice tone="warning">{sessionNotice}</Notice>}
      {errors.form && <Notice tone="error">{errors.form}</Notice>}

      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Email" error={errors.email}>
          <input
            ref={emailRef}
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password" error={errors.password}>
          <input
            ref={passwordRef}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <label className="check">
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
          <span>Show what I am typing</span>
        </label>
        <button type="submit" className="btn btn-large" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="hint after-form">Forgotten your password? Contact your exam organiser.</p>
    </div>
  );
}
