import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { incidentApi } from "../api/client.js";
import FormError from "../components/FormError.jsx";
import IncidentFormFields from "../components/IncidentFormFields.jsx";
import PageHeading from "../components/PageHeading.jsx";

const emptyIncident = {
  title: "",
  description: "",
  service: "",
  severity: "SEV3",
  assignee: "",
};

export default function CreateIncidentPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyIncident);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    const payload = {
      title: form.title,
      description: form.description,
      service: form.service,
      severity: form.severity,
      ...(form.assignee.trim() ? { assignee: form.assignee.trim() } : {}),
    };

    try {
      const response = await incidentApi.create(payload);
      navigate(`/incidents/${response.data.id}`, {
        replace: true,
        state: { notice: "Incident created." },
      });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="NEW RECORD"
        title="Create incident"
        description="Capture the initial details. New incidents start in Open status."
        actions={<Link className="button button-secondary" to="/incidents">Cancel</Link>}
      />
      <section className="panel form-panel">
        <form className="stacked-form" onSubmit={submit}>
          <FormError error={error} />
          <IncidentFormFields form={form} setForm={setForm} />
          <div className="form-actions">
            <Link className="button button-secondary" to="/incidents">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={submitting}>
              {submitting ? "Creating…" : "Create incident"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
