import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../shared/context/AuthContext';
import { useToast } from '../shared/Toast';
import './styles/admin.css';

function AdminLogin() {
  const { session, login } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (session) return <Navigate to="/admin" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const signedIn = await login(email, password);
      notify(`Welcome back, ${signedIn.fullName}.`);
      navigate(location.state?.from?.pathname || '/admin', { replace: true });
    } catch (loginError) {
      setError(loginError.status === 401
        ? 'Incorrect email or password.'
        : loginError.message || 'Unable to sign in. Try again later.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="admin-root admin-login-screen">
      <section className="admin-login-card">
        <Link className="admin-login-brand" to="/">eBarangay Connect <span>Staff Console</span></Link>
        <p className="admin-eyebrow">Authorized personnel only</p>
        <h1>Staff sign in</h1>
        <p className="admin-muted">Use your verified administrator account to continue.</p>
        <form onSubmit={submit}>
          <label className="admin-label" htmlFor="staff-email">Email</label>
          <input id="staff-email" className="admin-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
          <label className="admin-label" htmlFor="staff-password">Password</label>
          <input id="staff-password" className="admin-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          <button className="admin-button primary admin-login-submit" type="submit" disabled={saving}>{saving ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <a className="admin-back-link" href="/">← Back to public website</a>
      </section>
    </main>
  );
}

export default AdminLogin;
