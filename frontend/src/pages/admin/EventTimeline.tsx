import { eventLabel, formatTime } from '../../lib/format';
import type { IntegrityEventItem } from '../../types/api';

export function EventTimeline({ events }: { events: IntegrityEventItem[] }) {
  if (events.length === 0) return <p>Nothing was noted during this exam.</p>;
  return (
    <ol className="timeline">
      {events.map((event) => (
        <li key={event.id} className={/LOSS|SWITCH|UNAUTHORIZED/.test(event.eventType) ? 'counts' : ''}>
          <time dateTime={event.occurredAt}>{formatTime(event.occurredAt, true)}</time>
          <span>{eventLabel(event)}</span>
        </li>
      ))}
    </ol>
  );
}
