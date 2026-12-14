import { GuideVideo, guidesFor } from '../components/Guides';
import { PageHead } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const GROUPS = [
  ['CANDIDATE', 'For students'],
  ['ADMIN', 'For examiners']
] as const;

export function HelpPage() {
  const { user } = useAuth();
  const groups = GROUPS.filter(([role]) => !user || user.role === role);
  return (
    <div className="page">
      <PageHead title="How to use ProctorX" intro="Short videos of the real app." />
      {groups.map(([role, title]) => (
        <section key={role}>
          {groups.length > 1 && <h2>{title}</h2>}
          <div className="guides">
            {guidesFor(role).map((guide) => (
              <GuideVideo key={guide.id} guide={guide} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
