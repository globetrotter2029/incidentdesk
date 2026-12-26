import { formatDate } from "./IncidentTable.jsx";

export default function IncidentTimeline({ events }) {
  if (events.length === 0) {
    return (
      <p className="muted-copy">
        No comments or status changes have been recorded yet.
      </p>
    );
  }

  return (
    <ol className="timeline">
      {events.map((event) => (
        <li className="timeline-item" key={event.id}>
          <span
            className={`timeline-marker ${event.type}`}
            aria-hidden="true"
          />
          <div className="timeline-content">
            <div className="timeline-heading">
              <strong>{event.actor?.name || "IncidentDesk user"}</strong>
              <time dateTime={event.createdAt}>{formatDate(event.createdAt)}</time>
            </div>
            {event.type === "comment" ? (
              <p>{event.comment}</p>
            ) : (
              <p>
                Changed status from <strong>{event.previousStatus}</strong> to{" "}
                <strong>{event.newStatus}</strong>
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
