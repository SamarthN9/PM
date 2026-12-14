import { useCallback, useState } from 'react';
import { adminApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { Loading, Notice, PageHead } from '../../components/ui';
import { auditLabel, formatDateTime } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';
import type { AuditVerifyResult } from '../../types/api';

const PAGE_SIZE = 25;

export function AdminAuditPage() {
  const [page, setPage] = useState(0);
  const load = useCallback(async () => {
    const [audit, people] = await Promise.all([
      adminApi.listAuditRecords(PAGE_SIZE, page * PAGE_SIZE),
      adminApi.listUsers()
    ]);
    return { ...audit, names: new Map(people.users.map((u) => [u.id, u.name])) };
  }, [page]);
  const { data, error } = useLiveData(load);
  const [result, setResult] = useState<AuditVerifyResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    setCheckError(null);
    try {
      setResult(await adminApi.verifyAuditChain());
    } catch (err) {
      setResult(null);
      setCheckError(errorText(err, 'The check could not be completed. Please try again.'));
    } finally {
      setChecking(false);
    }
  };

  if (!data && !error) return <Loading>Loading the audit trail…</Loading>;
  const lastPage = data ? Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1) : 0;

  return (
    <div className="page">
      <PageHead
        title="Audit trail"
        intro="Each record carries the fingerprint of the one before it, so any change breaks the chain."
      >
        <WatchGuide id="audit" />
        <button type="button" className="btn" onClick={() => void check()} disabled={checking}>
          {checking ? 'Checking…' : 'Check the whole trail'}
        </button>
      </PageHead>

      {error && <Notice tone="error">{error}</Notice>}
      {checkError && <Notice tone="error">{checkError}</Notice>}
      {result?.valid && (
        <Notice tone="success">
          <strong>All {result.checkedCount} records match.</strong> Nothing has been changed.
          {result.headHash && (
            <>
              {' '}
              Keep a copy of the latest fingerprint somewhere else. If the newest records were ever removed, it would no
              longer match:
              <code className="fingerprint">{result.headHash}</code>
            </>
          )}
        </Notice>
      )}
      {result && !result.valid && (
        <Notice tone="error">
          <strong>The trail was altered at record {result.brokenAtSequence}.</strong> The {result.checkedCount} records
          before it still match. Reason: {result.reason}.
        </Notice>
      )}

      {data && (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Audit records">
            <table>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">What happened</th>
                  <th scope="col">Who</th>
                  <th scope="col">When</th>
                  <th scope="col">Fingerprint</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r.id} className={result?.brokenAtSequence === r.sequence ? 'row-broken' : undefined}>
                    <td>{r.sequence}</td>
                    <th scope="row">{auditLabel(r.eventType)}</th>
                    <td>{r.actorId && r.eventType !== 'INTEGRITY_FLAG_CREATED' ? (data.names.get(r.actorId) ?? 'Removed account') : 'System'}</td>
                    <td>{formatDateTime(r.timestamp)}</td>
                    <td>
                      <code title={r.currentHash}>{r.currentHash.slice(0, 10)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lastPage > 0 && (
            <div className="row">
              <button type="button" className="btn btn-quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Newer
              </button>
              <span>
                Page {page + 1} of {lastPage + 1}
              </span>
              <button
                type="button"
                className="btn btn-quiet"
                disabled={page >= lastPage}
                onClick={() => setPage(page + 1)}
              >
                Older
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
