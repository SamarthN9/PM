import { candidateApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { Loading, Notice, PageHead } from '../../components/ui';
import { useLiveData } from '../../lib/hooks';
import { FlagCase } from './FlagCase';

export function CandidateAppealsPage() {
  const { data, error, reload } = useLiveData(candidateApi.listFlags, 5_000);
  if (!data && !error) return <Loading>Loading your reviews…</Loading>;

  return (
    <div className="page page-read">
      <PageHead
        title="Reviews and appeals"
        intro="A review does not mean you did anything wrong. It never changes your result by itself."
      >
        <WatchGuide id="appeal" />
      </PageHead>
      {error && <Notice tone="error">{error}</Notice>}
      {data?.flags.length === 0 && (
        <section className="empty">
          <h2>Nothing to review</h2>
          <p>All clear.</p>
        </section>
      )}
      {data?.flags.map((flag) => (
        <FlagCase key={flag.id} flag={flag} onSent={reload} />
      ))}
    </div>
  );
}
