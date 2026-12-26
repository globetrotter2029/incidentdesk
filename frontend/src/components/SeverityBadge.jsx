export default function SeverityBadge({ severity }) {
  return <span className={`badge severity-badge ${severity.toLowerCase()}`}>{severity}</span>;
}
