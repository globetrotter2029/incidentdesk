import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError, incidentApi } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { ErrorState, LoadingState } from "../components/Feedback.jsx";
import IncidentTimeline from "../components/IncidentTimeline.jsx";
import { formatDate } from "../components/IncidentTable.jsx";
import PageHeading from "../components/PageHeading.jsx";
import SeverityBadge from "../components/SeverityBadge.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

export default function IncidentDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [incident, setIncident] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [postmortem, setPostmortem] = useState({
    rootCause: "",
    fix: "",
    prevention: "",
  });
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice || "");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await incidentApi.get(id);
      setIncident(response.data.incident);
      setTimeline(response.data.timeline);
      setPostmortem({
        rootCause: response.data.incident.rootCause || "",
        fix: response.data.incident.fix || "",
        prevention: response.data.incident.prevention || "",
      });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function transition(nextStatus) {
    if (submitting) return;
    setError(null);
    setNotice("");

    if (nextStatus === "Closed") {
      const incomplete = ["rootCause", "fix", "prevention"].filter(
        (field) => !postmortem[field].trim(),
      );
      if (incomplete.length > 0) {
        setError(new ApiError("Complete all postmortem fields before closing.", {
          code: "INCOMPLETE_POSTMORTEM",
          details: incomplete.map((field) => ({
            field,
            message: `${field} must contain text.`,
          })),
        }));
        return;
      }
    }

    setSubmitting(true);
    try {
      if (nextStatus === "Closed") {
        await incidentApi.updatePostmortem(id, postmortem);
      }
      await incidentApi.changeStatus(id, nextStatus);
      await load();
      setNotice(`Incident status changed to ${nextStatus}.`);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  async function savePostmortem(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice("");
    try {
      const response = await incidentApi.updatePostmortem(id, postmortem);
      setPostmortem({
        rootCause: response.data.rootCause,
        fix: response.data.fix,
        prevention: response.data.prevention,
      });
      setNotice("Postmortem draft saved.");
      await load();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  async function addComment(event) {
    event.preventDefault();
    const trimmedComment = comment.trim();
    if (submitting || !trimmedComment) return;
    setSubmitting(true);
    setError(null);
    setNotice("");
    try {
      await incidentApi.addComment(id, trimmedComment);
      setComment("");
      await load();
      setNotice("Comment added to the timeline.");
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteIncident() {
    if (user.role !== "admin" || submitting) return;
    const confirmed = window.confirm(
      "Delete this incident and its timeline permanently? This cannot be undone.",
    );
    if (!confirmed) return;

    setSubmitting(true);
    setError(null);
    try {
      await incidentApi.delete(id);
      navigate("/incidents", {
        replace: true,
        state: { notice: "Incident deleted." },
      });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading incident details…" />;
  if (error && !incident) return <ErrorState error={error} onRetry={load} />;
  if (!incident) return null;

  const transitions = {
    Open: [{ status: "Investigating", label: "Start investigation" }],
    Investigating: [{ status: "Resolved", label: "Resolve incident" }],
    Resolved: [
      { status: "Investigating", label: "Reopen incident" },
      { status: "Closed", label: "Close incident" },
    ],
    Closed: [],
  }[incident.status];

  return (
    <>
      <PageHeading
        eyebrow={incident.service}
        title={incident.title}
        description={`Created ${formatDate(incident.createdAt)}`}
        actions={
          <>
            <Link className="button button-secondary" to={`/incidents/${id}/edit`}>Edit incident</Link>
            {user.role === "admin" && (
              <button className="button button-danger" type="button" onClick={deleteIncident} disabled={submitting}>
                Delete
              </button>
            )}
          </>
        }
      />

      {notice && <div className="notice-banner" role="status">{notice}</div>}
      {error && <div className="notice-error" role="alert">
        <strong>{error.message}</strong>
        {error.details?.length > 0 && (
          <ul>{error.details.map((detail, index) => (
            <li key={`${detail.field || "error"}-${index}`}>
              {detail.field ? `${detail.field}: ` : ""}{detail.message}
            </li>
          ))}</ul>
        )}
      </div>}

      <section className="panel incident-summary">
        <div className="incident-summary-top">
          <div className="badge-row">
            <SeverityBadge severity={incident.severity} />
            <StatusBadge status={incident.status} />
          </div>
          <div className="workflow-actions" aria-label="Status workflow">
            {transitions.map((item) => (
              <button
                className={`button ${item.status === "Closed" ? "button-primary" : "button-secondary"}`}
                key={item.status}
                type="button"
                disabled={submitting}
                onClick={() => transition(item.status)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <h2>Description</h2>
        <p className="incident-description">{incident.description}</p>
        <div className="detail-meta-grid">
          <div className="detail-meta">
            <span>Service</span>
            <strong>{incident.service}</strong>
          </div>
          <div className="detail-meta">
            <span>Created by</span>
            <strong>{incident.creator?.name || "—"}</strong>
            {incident.creator?.email && <small>{incident.creator.email}</small>}
            {incident.creator?.id && <small>ID: {incident.creator.id}</small>}
          </div>
          <div className="detail-meta">
            <span>Assignee</span>
            <strong>{incident.assignee?.name || "Unassigned"}</strong>
            {incident.assignee?.email && <small>{incident.assignee.email}</small>}
            {incident.assignee?.id && <small>ID: {incident.assignee.id}</small>}
          </div>
          <div className="detail-meta">
            <span>Created</span>
            <strong>{formatDate(incident.createdAt)}</strong>
          </div>
          <div className="detail-meta">
            <span>Last updated</span>
            <strong>{formatDate(incident.updatedAt)}</strong>
          </div>
          {incident.resolvedAt && (
            <div className="detail-meta">
              <span>Resolved</span>
              <strong>{formatDate(incident.resolvedAt)}</strong>
            </div>
          )}
          {incident.closedAt && (
            <div className="detail-meta">
              <span>Closed</span>
              <strong>{formatDate(incident.closedAt)}</strong>
            </div>
          )}
        </div>
      </section>

      <div className="details-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Postmortem</h2>
              <p>Save drafts at any time. All fields are required to close.</p>
            </div>
          </div>
          <form className="stacked-form postmortem-form" onSubmit={savePostmortem}>
            <label htmlFor="rootCause">Root cause</label>
            <textarea
              id="rootCause"
              rows={3}
              value={postmortem.rootCause}
              onChange={(event) => setPostmortem({ ...postmortem, rootCause: event.target.value })}
              disabled={incident.status === "Closed"}
            />
            <label htmlFor="fix">Fix</label>
            <textarea
              id="fix"
              rows={3}
              value={postmortem.fix}
              onChange={(event) => setPostmortem({ ...postmortem, fix: event.target.value })}
              disabled={incident.status === "Closed"}
            />
            <label htmlFor="prevention">Prevention</label>
            <textarea
              id="prevention"
              rows={3}
              value={postmortem.prevention}
              onChange={(event) => setPostmortem({ ...postmortem, prevention: event.target.value })}
              disabled={incident.status === "Closed"}
            />
            {incident.status !== "Closed" && (
              <button className="button button-secondary align-start" type="submit" disabled={submitting}>
                {submitting ? "Saving…" : "Save postmortem draft"}
              </button>
            )}
          </form>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Activity timeline</h2>
              <p>Comments and status changes, oldest first.</p>
            </div>
          </div>
          <IncidentTimeline events={timeline} />
          {incident.status !== "Closed" && (
            <form className="comment-form" onSubmit={addComment}>
              <label htmlFor="comment">Add a comment</label>
              <textarea
                id="comment"
                rows={3}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Share an update with the response team…"
                required
              />
              <button
                className="button button-primary align-start"
                type="submit"
                disabled={submitting || !comment.trim()}
              >
                {submitting ? "Adding…" : "Add comment"}
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
