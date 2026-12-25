import { Link } from "react-router-dom";
import SeverityBadge from "./SeverityBadge.jsx";
import StatusBadge from "./StatusBadge.jsx";

export function formatDate(value, includeTime = true) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" } : {}),
  }).format(date);
}

export default function IncidentTable({ incidents, compact = false }) {
  return (
    <div className="table-scroll">
      <table className={`incident-table${compact ? " incident-table-compact" : ""}`}>
        <thead>
          <tr>
            <th scope="col">Incident</th>
            <th scope="col">Severity</th>
            <th scope="col">Status</th>
            <th scope="col">Assignee</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          {incidents.map((incident) => (
            <tr key={incident.id}>
              <td>
                <Link className="incident-title-link" to={`/incidents/${incident.id}`}>
                  {incident.title}
                </Link>
                <span className="incident-subtitle">
                  {incident.service}
                  {!compact && incident.description
                    ? ` · ${incident.description}`
                    : ""}
                </span>
              </td>
              <td><SeverityBadge severity={incident.severity} /></td>
              <td><StatusBadge status={incident.status} /></td>
              <td>{incident.assignee?.name || "Unassigned"}</td>
              <td className="table-date">{formatDate(incident.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
