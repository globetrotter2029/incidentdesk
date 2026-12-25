export default function StatusBadge({ status }) {
  const className = status.toLowerCase().replace(/\s+/g, "-");
  return <span className={`badge status-badge ${className}`}>{status}</span>;
}
