import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { adminApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import {
  AlertFlagIcon,
  AuditChainIcon,
  ExamDocIcon,
  ShieldCheckIcon
} from '../../components/Icons';
import type {
  AdminDashboardMetrics,
  AdminUserItem,
  AuditRecordItem,
  AuditVerifyResult
} from '../../types/api';

export function AdminDashboardPage() {
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [auditRecords, setAuditRecords] = useState<AuditRecordItem[]>([]);
  const [verifyResult, setVerifyResult] = useState<AuditVerifyResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [candName, setCandName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candPassword, setCandPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  const nameId = useId();
  const emailId = useId();
  const pwdId = useId();

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, usersRes, auditRes] = await Promise.all([
        adminApi.getDashboard(),
        adminApi.listUsers(),
        adminApi.listAuditRecords(15, 0)
      ]);
      setMetrics(dashRes.metrics);
      setUsers(usersRes.users);
      setAuditRecords(auditRes.records);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleVerifyAudit = async () => {
    setVerifying(true);
    setError(null);
    try {
      const res = await adminApi.verifyAuditChain();
      setVerifyResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Audit chain verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCreateCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserErr(null);
    setUserMsg(null);
    if (candName.trim().length < 2) {
      setUserErr('Candidate name must be at least 2 characters.');
      return;
    }
    if (candPassword.length < 8) {
      setUserErr('Password must be at least 8 characters.');
      return;
    }

    setCreatingUser(true);
    try {
      const res = await adminApi.createCandidate({
        name: candName.trim(),
        email: candEmail.trim(),
        password: candPassword
      });
      setUserMsg(`Created candidate account for ${res.user.email}.`);
      setCandName('');
      setCandEmail('');
      setCandPassword('');
      await loadAll();
    } catch (err) {
      setUserErr(err instanceof ApiClientError ? err.message : 'Failed to create candidate.');
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <div>
      <div className="page-header card-3d hero-panel">
        <div>
          <span className="spatial-eyebrow">
            <ShieldCheckIcon size={15} /> Integrity Operations Center
          </span>
          <h1>Administration Dashboard</h1>
          <p className="subtitle">Live examination, integrity, appeal, and audit metrics.</p>
        </div>
        <div className="btn-row">
          <Link to="/admin/exams" className="btn">
            <ExamDocIcon size={16} /> Manage Examinations
          </Link>
          <Link to="/admin/reviews" className="btn btn-secondary">
            <AlertFlagIcon size={16} /> Review Flags &amp; Appeals
          </Link>
        </div>
      </div>

      {error && (
        <AlertBanner variant="error" role="alert">
          {error}
        </AlertBanner>
      )}

      {loading && !metrics ? (
        <div className="card" role="status">
          Loading dashboard metrics...
        </div>
      ) : (
        metrics && (
          <div className="grid-metrics">
            <div className="metric-card metric-card-3d">
              <p className="metric-label">Total Examinations</p>
              <p className="metric-value">{metrics.totalExaminations}</p>
            </div>
            <div className="metric-card metric-card-3d">
              <p className="metric-label">Total Attempts</p>
              <p className="metric-value">{metrics.totalAttempts}</p>
            </div>
            <div className="metric-card metric-card-3d metric-card-warn">
              <p className="metric-label">Integrity Flags</p>
              <p className="metric-value">{metrics.totalIntegrityFlags}</p>
            </div>
            <div className="metric-card metric-card-3d metric-card-ok">
              <p className="metric-label">Flags: No Violation</p>
              <p className="metric-value">{metrics.noViolationFlagsCount}</p>
            </div>
            <div className="metric-card metric-card-3d">
              <p className="metric-label">Total Appeals</p>
              <p className="metric-value">{metrics.totalAppeals}</p>
            </div>
            <div className="metric-card metric-card-3d metric-card-ok">
              <p className="metric-label">Resolved Appeals</p>
              <p className="metric-value">{metrics.resolvedAppealsCount}</p>
            </div>
          </div>
        )
      )}

      <div className="split-grid">
        <section className="card">
          <h2 id="create-candidate-heading">Create Candidate Account</h2>
          <p className="field-hint">
            Public self-registration is disabled. Only administrators can provision candidate accounts.
          </p>
          {userErr && (
            <AlertBanner variant="error" role="alert">
              {userErr}
            </AlertBanner>
          )}
          {userMsg && (
            <AlertBanner variant="success" role="status">
              {userMsg}
            </AlertBanner>
          )}
          <form className="form-stack" onSubmit={handleCreateCandidate}>
            <div className="field">
              <label htmlFor={nameId}>Full name</label>
              <input
                id={nameId}
                type="text"
                required
                minLength={2}
                value={candName}
                onChange={(e) => setCandName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={emailId}>Email</label>
              <input
                id={emailId}
                type="email"
                required
                autoCorrect="off"
                autoCapitalize="none"
                value={candEmail}
                onChange={(e) => setCandEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={pwdId}>Initial password</label>
              <input
                id={pwdId}
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={candPassword}
                onChange={(e) => setCandPassword(e.target.value)}
              />
              <span className="field-hint">Minimum 8 characters.</span>
            </div>
            <button type="submit" className="btn" disabled={creatingUser}>
              {creatingUser ? 'Creating...' : 'Create Candidate'}
            </button>
          </form>
        </section>

        <section className="card card-3d">
          <h2 id="audit-verify-heading">
            <AuditChainIcon size={18} className="inline-icon" /> Tamper-Evident Audit Chain
          </h2>
          <p className="field-hint">
            Verify cryptographic hash links across all stored audit records.
          </p>
          <div className="btn-row" style={{ marginBottom: '1rem' }}>
            <button type="button" className="btn" onClick={handleVerifyAudit} disabled={verifying}>
              {verifying ? 'Verifying...' : 'Verify Audit Chain'}
            </button>
          </div>
          {verifyResult && (
            <AlertBanner variant={verifyResult.valid ? 'success' : 'error'}>
              {verifyResult.valid ? (
                <>
                  <strong>Chain intact:</strong> Verified {verifyResult.checkedCount} audit records.
                </>
              ) : (
                <>
                  <strong>Tampering or gap detected:</strong> Sequence{' '}
                  {verifyResult.brokenAtSequence ?? 'unknown'} ({verifyResult.reason}).
                </>
              )}
            </AlertBanner>
          )}

          {auditRecords.length === 0 ? (
            <p className="subtitle">No audit records available.</p>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Recent audit events">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Seq</th>
                    <th scope="col">Event</th>
                    <th scope="col">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {auditRecords.map((rec) => (
                    <tr key={rec.id}>
                      <th scope="row">#{rec.sequence}</th>
                      <td data-label="Event">{rec.eventType}</td>
                      <td data-label="Timestamp">{new Date(rec.timestamp).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2 id="users-heading">Registered Accounts ({users.length})</h2>
        {users.length === 0 ? (
          <p className="subtitle">No accounts found.</p>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="users-heading">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <th scope="row">{u.name}</th>
                    <td data-label="Email">{u.email}</td>
                    <td data-label="Role">{u.role}</td>
                    <td data-label="Created">{new Date(u.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
