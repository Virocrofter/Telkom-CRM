import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResetMsg('');
    const { error } = await supabase!.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError(error.message);
  }

  async function handleForgot() {
    if (!email) {
      setError('Enter your email address first, then click Forgot password.');
      return;
    }
    setBusy(true);
    setError('');
    const { error } = await supabase!.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    setBusy(false);
    setResetMsg(error ? error.message : 'Password reset email sent — check your inbox.');
  }

  return (
    <div className="center-screen">
      <form className="panel" onSubmit={handleSubmit}>
        <h2>Telekoms Wireless CRM</h2>
        <p className="muted-text">Sign in with your staff account.</p>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && <p className="error-msg">{error}</p>}
        {resetMsg && <p className="muted-text">{resetMsg}</p>}
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <button className="btn btn-sm" type="button" onClick={handleForgot} disabled={busy}>
            Forgot password?
          </button>
        </div>
      </form>
    </div>
  );
}
