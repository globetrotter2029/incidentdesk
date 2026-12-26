import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { incidentApi } from "../api/client.js";
import { EmptyState, ErrorState, LoadingState } from "../components/Feedback.jsx";
import IncidentTable from "../components/IncidentTable.jsx";
import PageHeading from "../components/PageHeading.jsx";

const initialFilters = {
  search: "",
  severity: "",
  status: "",
  service: "",
  assignee: "",
  sort: "-createdAt",
};

export default function IncidentsPage() {
  const location = useLocation();
  const [filters, setFilters] = useState(initialFilters);
  const [query, setQuery] = useState({ page: 1, limit: 20, sort: "-createdAt" });
  const [incidents, setIncidents] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await incidentApi.list(query);
      setIncidents(response.data);
      setMeta(response.meta);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  function applyFilters(event) {
    event.preventDefault();
    const nextQuery = { page: 1, limit: 20, sort: filters.sort };
    for (const field of ["search", "severity", "status", "service", "assignee"]) {
      const value = filters[field].trim();
      if (value) {
        nextQuery[field] = value;
      }
    }
    setQuery(nextQuery);
  }

  function clearFilters() {
    setFilters(initialFilters);
    setQuery({ page: 1, limit: 20, sort: "-createdAt" });
  }

  function changePage(page) {
    setQuery((current) => ({ ...current, page }));
  }

  return (
    <>
      <PageHeading
        eyebrow="RESPONSE TRACKING"
        title="Incidents"
        description="Search, filter, and review incidents across your services."
        actions={<Link className="button button-primary" to="/incidents/new">+ Create incident</Link>}
      />

      {location.state?.notice && (
        <div className="notice-banner" role="status">{location.state.notice}</div>
      )}
      <section className="panel filter-panel">
        <form className="filter-form" onSubmit={applyFilters}>
          <div className="filter-field filter-search">
            <label htmlFor="search">Search</label>
            <input
              id="search"
              type="search"
              placeholder="Title or description"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value })}
            />
          </div>
          <div className="filter-field">
            <label htmlFor="filter-severity">Severity</label>
            <select
              id="filter-severity"
              value={filters.severity}
              onChange={(event) => setFilters({ ...filters, severity: event.target.value })}
            >
              <option value="">All severities</option>
              {["SEV1", "SEV2", "SEV3", "SEV4"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filter-status">Status</label>
            <select
              id="filter-status"
              value={filters.status}
              onChange={(event) => setFilters({ ...filters, status: event.target.value })}
            >
              <option value="">All statuses</option>
              {["Open", "Investigating", "Resolved", "Closed"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="filter-service">Service</label>
            <input
              id="filter-service"
              type="text"
              placeholder="Exact service name"
              value={filters.service}
              onChange={(event) => setFilters({ ...filters, service: event.target.value })}
            />
          </div>
          <div className="filter-field">
            <label htmlFor="filter-assignee">Assignee</label>
            <input
              id="filter-assignee"
              type="text"
              placeholder="Engineer ID or unassigned"
              value={filters.assignee}
              onChange={(event) => setFilters({ ...filters, assignee: event.target.value })}
            />
          </div>
          <div className="filter-field">
            <label htmlFor="sort">Sort by</label>
            <select
              id="sort"
              value={filters.sort}
              onChange={(event) => setFilters({ ...filters, sort: event.target.value })}
            >
              <option value="-createdAt">Newest created</option>
              <option value="createdAt">Oldest created</option>
              <option value="-updatedAt">Recently updated</option>
              <option value="updatedAt">Least recently updated</option>
              <option value="-severity">Severity: high to low</option>
              <option value="severity">Severity: low to high</option>
            </select>
          </div>
          <div className="filter-actions">
            <button className="button button-primary" type="submit">Apply filters</button>
            <button className="button button-quiet" type="button" onClick={clearFilters}>Clear</button>
          </div>
        </form>
      </section>

      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2>All incidents</h2>
            <p>{meta.total} {meta.total === 1 ? "incident" : "incidents"} found</p>
          </div>
          {meta.total > 0 && (
            <span className="page-count">
              Showing {((meta.page - 1) * meta.limit) + 1}–{Math.min(meta.page * meta.limit, meta.total)}
            </span>
          )}
        </div>
        {loading ? (
          <LoadingState label="Loading incidents…" />
        ) : error ? (
          <ErrorState error={error} onRetry={load} />
        ) : incidents.length > 0 ? (
          <>
            <IncidentTable incidents={incidents} />
            {meta.pages > 1 && (
              <div className="pagination">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => changePage(meta.page - 1)}
                >
                  Previous
                </button>
                <span>Page {meta.page} of {meta.pages}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={meta.page >= meta.pages}
                  onClick={() => changePage(meta.page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title={query.search || query.severity || query.status || query.service || query.assignee
              ? "No matching incidents"
              : "No incidents yet"}
            message={query.search || query.severity || query.status || query.service || query.assignee
              ? "Try changing or clearing the filters."
              : "Create the first incident to start tracking response."}
            action={query.search || query.severity || query.status || query.service || query.assignee
              ? <button className="button button-secondary" type="button" onClick={clearFilters}>Clear filters</button>
              : <Link className="button button-primary" to="/incidents/new">Create incident</Link>}
          />
        )}
      </section>
    </>
  );
}
