import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { dashboardApi, incidentApi } from "../api/client.js";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback.jsx";
import IncidentTable from "../components/IncidentTable.jsx";
import PageHeading from "../components/PageHeading.jsx";

const severities = ["SEV1", "SEV2", "SEV3", "SEV4"];

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardResponse, incidentsResponse] = await Promise.all([
        dashboardApi.getSummary(),
        incidentApi.list({ page: 1, limit: 5, sort: "-createdAt" }),
      ]);
      setSummary(dashboardResponse.data);
      setRecent(incidentsResponse.data);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <LoadingState label="Loading your dashboard…" />;
  }
  if (error) {
    return <ErrorState error={error} onRetry={load} />;
  }

  const counts = summary.openBySeverity;
  const openCount = Object.values(counts).reduce((total, count) => total + count, 0);
  const maxCount = Math.max(1, ...severities.map((severity) => counts[severity]));

  return (
    <>
      <PageHeading
        eyebrow="INCIDENT RESPONSE"
        title="Dashboard"
        description="A current view of active incidents and resolution performance."
        actions={
          <Link className="button button-primary" to="/incidents/new">
            <span aria-hidden="true">+</span> Create incident
          </Link>
        }
      />

      <section className="metric-grid" aria-label="Incident metrics">
        <article className="metric-card">
          <span className="metric-label">Open incidents</span>
          <strong className="metric-value">{openCount}</strong>
          <span className="metric-note">Open and investigating</span>
        </article>
        <article className="metric-card">
          <span className="metric-label">Mean time to resolve</span>
          <strong className="metric-value">
            {summary.mttr.value === null ? "—" : `${summary.mttr.value}h`}
          </strong>
          <span className="metric-note">
            {summary.mttr.value === null
              ? "No resolved incidents yet"
              : "Average from creation to resolution"}
          </span>
        </article>
        <article className="metric-card metric-card-accent">
          <span className="metric-label">Highest active severity</span>
          <strong className="metric-value">
            {counts.SEV1 > 0 ? "SEV1" : counts.SEV2 > 0 ? "SEV2" : counts.SEV3 > 0 ? "SEV3" : counts.SEV4 > 0 ? "SEV4" : "—"}
          </strong>
          <span className="metric-note">Based on active incident counts</span>
        </article>
      </section>

      <div className="dashboard-grid">
        <section className="panel severity-panel">
          <div className="panel-heading">
            <div>
              <h2>Active incidents by severity</h2>
              <p>Current open and investigating incidents</p>
            </div>
            <span className="panel-total">{openCount} total</span>
          </div>
          <div className="severity-chart">
            {severities.map((severity) => (
              <div className="severity-row" key={severity}>
                <span className={`severity-key ${severity.toLowerCase()}`}>{severity}</span>
                <div
                  className="severity-track"
                  role="img"
                  aria-label={`${severity}: ${counts[severity]} incidents`}
                >
                  <span
                    className={`severity-fill ${severity.toLowerCase()}`}
                    style={{ width: `${(counts[severity] / maxCount) * 100}%` }}
                  />
                </div>
                <strong className="severity-count">{counts[severity]}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent incidents</h2>
              <p>Latest activity in your workspace</p>
            </div>
            <Link className="subtle-link" to="/incidents">View all</Link>
          </div>
          {recent.length > 0 ? (
            <IncidentTable incidents={recent} compact />
          ) : (
            <EmptyState
              title="No incidents yet"
              message="Create an incident to begin tracking response."
              action={<Link className="button button-secondary" to="/incidents/new">Create incident</Link>}
            />
          )}
        </section>
      </div>
    </>
  );
}
