import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { incidentApi } from "../api/client.js";
import { ErrorState, LoadingState } from "../components/Feedback.jsx";
import FormError from "../components/FormError.jsx";
import IncidentFormFields from "../components/IncidentFormFields.jsx";
import PageHeading from "../components/PageHeading.jsx";

function toForm(incident) {
  return {
    title: incident.title,
    description: incident.description,
    service: incident.service,
    severity: incident.severity,
    assignee: incident.assignee?.id || "",
  };
}

export default function EditIncidentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [incident, setIncident] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await incidentApi.get(id);
      setIncident(response.data.incident);
      setForm(toForm(response.data.incident));
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(event) {
    event.preventDefault();
    if (submitting || !incident || !form) return;

    const initial = toForm(incident);
    const updates = {};
    for (const field of ["title", "description", "service", "severity"]) {
      if (form[field] !== initial[field]) {
        updates[field] = form[field];
      }
    }
    if (form.assignee !== initial.assignee) {
      updates.assignee = form.assignee.trim() || null;
    }

    if (Object.keys(updates).length === 0) {
      setError({
        message: "No changes to save.",
        details: [],
      });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await incidentApi.update(id, updates);
      navigate(`/incidents/${id}`, {
        replace: true,
        state: { notice: "Incident details updated." },
      });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label="Loading incident…" />;
  if (error && !incident) return <ErrorState error={error} onRetry={load} />;
  if (!incident || !form) return null;

  return (
    <>
      <PageHeading
        eyebrow="INCIDENT DETAILS"
        title="Edit incident"
        description={`Update editable details for ${incident.title}.`}
        actions={<Link className="button button-secondary" to={`/incidents/${id}`}>Cancel</Link>}
      />
      <section className="panel form-panel">
        <form className="stacked-form" onSubmit={submit}>
          <FormError error={error} />
          <IncidentFormFields form={form} setForm={setForm} />
          <div className="form-actions">
            <Link className="button button-secondary" to={`/incidents/${id}`}>Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}>
              {submitting ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
