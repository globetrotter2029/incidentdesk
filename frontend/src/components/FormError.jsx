export default function FormError({ error }) {
  if (!error) {
    return null;
  }

  return (
    <div className="form-error" role="alert">
      <p>{error.message}</p>
      {error.details.length > 0 && (
        <ul>
          {error.details.map((detail, index) => (
            <li key={`${detail.field || "error"}-${index}`}>
              {detail.field ? `${detail.field}: ` : ""}
              {detail.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
