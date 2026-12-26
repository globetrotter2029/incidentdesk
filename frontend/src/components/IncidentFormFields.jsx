const severities = ["SEV1", "SEV2", "SEV3", "SEV4"];

export default function IncidentFormFields({ form, setForm }) {
  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <>
      <label htmlFor="title">Title</label>
      <input
        id="title"
        name="title"
        type="text"
        maxLength={200}
        required
        value={form.title}
        onChange={(event) => update("title", event.target.value)}
      />
      <label htmlFor="description">Description</label>
      <textarea
        id="description"
        name="description"
        rows={5}
        maxLength={10000}
        required
        value={form.description}
        onChange={(event) => update("description", event.target.value)}
      />
      <label htmlFor="service">Service</label>
      <input
        id="service"
        name="service"
        type="text"
        maxLength={100}
        required
        value={form.service}
        onChange={(event) => update("service", event.target.value)}
      />
      <label htmlFor="severity">Severity</label>
      <select
        id="severity"
        name="severity"
        required
        value={form.severity}
        onChange={(event) => update("severity", event.target.value)}
      >
        {severities.map((severity) => (
          <option key={severity} value={severity}>{severity}</option>
        ))}
      </select>
      <label htmlFor="assignee">Assignee engineer ID <span className="optional-label">optional</span></label>
      <input
        id="assignee"
        name="assignee"
        type="text"
        maxLength={24}
        pattern="[a-fA-F0-9]{24}"
        placeholder="24-character engineer ID"
        value={form.assignee}
        onChange={(event) => update("assignee", event.target.value)}
      />
      <p className="field-hint">
        Leave blank when the incident should be unassigned. The API accepts engineer IDs only.
      </p>
    </>
  );
}
