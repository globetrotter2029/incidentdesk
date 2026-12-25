import { Link } from "react-router-dom";

export default function AuthLayout({ children, title, description, footer }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <Link className="brand" to="/" aria-label="IncidentDesk">
          <span className="brand-mark" aria-hidden="true">I</span>
          <span>IncidentDesk</span>
        </Link>
        <div className="auth-heading">
          <h1 id="auth-title">{title}</h1>
          <p>{description}</p>
        </div>
        {children}
        <div className="auth-footer">{footer}</div>
      </section>
      <p className="auth-caption">Clear response. Stronger systems.</p>
    </main>
  );
}
