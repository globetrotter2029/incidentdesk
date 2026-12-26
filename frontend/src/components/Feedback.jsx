export function LoadingState({ label = "Loading…" }) {
  return (
    <div className="feedback-card" role="status" aria-live="polite">
      <span className="loading-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="feedback-card feedback-error" role="alert">
      <div>
        <strong>We couldn’t load this information.</strong>
        <p>{error?.message || "Please try again."}</p>
      </div>
      {onRetry && (
        <button className="button button-secondary" type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, message, action }) {
  return (
    <div className="empty-state">
      <span className="empty-state-mark" aria-hidden="true">—</span>
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}
