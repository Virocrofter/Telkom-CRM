import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { qk, useAllProfiles, useDemoMode, useSetDemoMode } from '../lib/queries';
import { generatePassword, invokeStaffFunction, type InvokeFn } from '../lib/team';
import { formatErrorMessage } from '../lib/errors';
import { ROLES, type Profile, type Role } from '../types';

const ROLES_LIST: Role[] = [...ROLES];

interface Props {
  myRole: Role;
  toast: (m: string) => void;
}

function makeInvokeFn(): InvokeFn {
  return (body: unknown) =>
    supabase!.functions.invoke('admin-staff', { body: body as Record<string, unknown> });
}

export default function TeamView({ myRole, toast }: Props) {
  const { data: profiles, error } = useAllProfiles();
  const { data: demoMode } = useDemoMode();
  const setDemoMode = useSetDemoMode();
  const qc = useQueryClient();
  const [editRow, setEditRow] = useState<{ id: string; role: Role; active: boolean; phone: string } | null>(null);
  const [rowError, setRowError] = useState('');
  const [savingRow, setSavingRow] = useState(false);
  const [showInvite, setShowInvite] = useState(false);

  const isAdmin = myRole === 'admin';

  async function saveRow(p: Profile) {
    if (!editRow || editRow.id !== p.id) return;
    setSavingRow(true);
    setRowError('');
    try {
      await invokeStaffFunction(makeInvokeFn(), {
        action: 'update', user_id: p.id, role: editRow.role, active: editRow.active, phone: editRow.phone,
      });
      toast('Staff updated.');
      setEditRow(null);
      void qc.invalidateQueries({ queryKey: ['all-profiles'] }).catch(() => {});
      void qc.invalidateQueries({ queryKey: qk.profiles }).catch(() => {});
    } catch (err) {
      setRowError(formatErrorMessage(err));
    } finally {
      setSavingRow(false);
    }
  }

  async function toggleDemo(checked: boolean) {
    try {
      await setDemoMode.mutateAsync(checked);
      toast(`Demo mode ${checked ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      const e = err as { code?: string };
      toast(e?.code === 'PGRST202' ? 'Run supabase/migrations/0004_team_churn_and_controls.sql first.' : formatErrorMessage(err));
    }
  }

  if (error) {
    return (
      <div className="page">
        <div className="panel">
          <h3>Team</h3>
          <p className="error-msg">{formatErrorMessage(error)}</p>
          {(error as { code?: string })?.code === '42501' && (
            <p className="muted-text">Run 0004 migration in the SQL Editor to enable team visibility for managers/admins.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="toolbar" style={{ padding: 0, marginBottom: '0.75rem' }}>
        <h3 style={{ margin: 0, flex: 1 }}>Team</h3>
        {isAdmin && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowInvite(true)}>Invite staff</button>
        )}
      </div>

      {isAdmin && (
        <div className="panel" style={{ width: '100%', maxWidth: 640, marginBottom: '1rem' }}>
          <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={demoMode?.enabled ?? true}
              disabled={setDemoMode.isPending}
              onChange={(e) => void toggleDemo(e.target.checked)}
            />
            Demo mode (show "Simulate Meta lead" button)
          </label>
        </div>
      )}

      {rowError && (
        <div className="panel" style={{ width: '100%', maxWidth: 900, marginBottom: '1rem', borderLeft: '4px solid var(--red)' }}>
          <p className="error-msg" style={{ margin: 0 }}>{rowError}</p>
        </div>
      )}

      <div className="table-wrap" style={{ padding: 0 }}>
        <table className="leads-table">
          <thead>
            <tr><th>Name</th><th>User ID</th><th>Role</th><th>Status</th><th>Phone</th>{isAdmin && <th></th>}</tr>
          </thead>
          <tbody>
            {(profiles ?? []).map((p) => {
              const editing = editRow?.id === p.id;
              return (
                <tr key={p.id}>
                  <td>{p.full_name || '—'}</td>
                  <td className="muted-text">{p.id.slice(0, 8)}…</td>
                  <td>
                    {isAdmin ? (
                      <select
                        value={editing ? editRow!.role : p.role}
                        disabled={!editing}
                        onChange={(e) => setEditRow((r) => r && r.id === p.id ? { ...r, role: e.target.value as Role } : r)}
                      >
                        {ROLES_LIST.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    ) : (
                      <span className="chip">{p.role}</span>
                    )}
                  </td>
                  <td>
                    {isAdmin && editing ? (
                      <label style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={editRow!.active}
                          onChange={(e) => setEditRow((r) => r && r.id === p.id ? { ...r, active: e.target.checked } : r)}
                        />
                        {editRow!.active ? 'Active' : 'Inactive'}
                      </label>
                    ) : (
                      <span className={`badge ${p.active ? 'badge-owner' : 'badge-today'}`}>{p.active ? 'Active' : 'Inactive'}</span>
                    )}
                  </td>
                  <td>
                    {isAdmin && editing ? (
                      <input
                        value={editRow!.phone}
                        onChange={(e) => setEditRow((r) => r && r.id === p.id ? { ...r, phone: e.target.value } : r)}
                      />
                    ) : (
                      p.phone || '—'
                    )}
                  </td>
                  {isAdmin && (
                    <td>
                      {editing ? (
                        <span style={{ display: 'flex', gap: '0.4rem' }}>
                          <button className="btn btn-primary btn-sm" onClick={() => void saveRow(p)} disabled={savingRow}>
                            {savingRow ? 'Saving…' : 'Save'}
                          </button>
                          <button className="btn btn-sm" onClick={() => { setEditRow(null); setRowError(''); }}>Cancel</button>
                        </span>
                      ) : (
                        <button
                          className="btn btn-sm"
                          onClick={() => setEditRow({ id: p.id, role: p.role, active: p.active, phone: p.phone })}
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {(profiles ?? []).length === 0 && (
              <tr><td colSpan={6} className="muted-text">No staff profiles visible yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showInvite && (
        <InviteStaffModal
          onClose={() => setShowInvite(false)}
          onInvited={() => {
            void qc.invalidateQueries({ queryKey: ['all-profiles'] }).catch(() => {});
            void qc.invalidateQueries({ queryKey: qk.profiles }).catch(() => {});
          }}
          toast={toast}
        />
      )}
    </div>
  );
}

interface InviteProps {
  onClose: () => void;
  onInvited: () => void;
  toast: (m: string) => void;
  /** Test hook: shorter timeout for the hang regression test. */
  timeoutMs?: number;
}

export function InviteStaffModal({ onClose, onInvited, toast, timeoutMs = 30_000 }: InviteProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [phone, setPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{ email: string; password: string } | null>(null);

  async function invite() {
    setBusy(true);
    setErrorMsg('');
    try {
      const result = await invokeStaffFunction<{ ok: boolean; user_id: string }>(
        makeInvokeFn(),
        { action: 'invite', email, password, full_name: fullName, role, phone },
        timeoutMs,
      );
      // Success UI first, then non-blocking refresh so a background refetch
      // failure can never turn a successful invite into an error state.
      setSuccess({ email, password });
      onInvited();
      toast(`Staff account created (${result.user_id.slice(0, 8)}…).`);
    } catch (err) {
      setErrorMsg(formatErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const passwordValid = password.length >= 8;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal" style={{ width: 'min(480px, 100%)' }}>
        <h3>Invite staff</h3>
        {success ? (
          <>
            <div className="panel outcome-success" style={{ width: '100%', marginBottom: '0.75rem' }}>
              <strong>Account created for {success.email}</strong>
              <p className="muted-text" style={{ margin: '0.35rem 0 0' }}>
                Temporary password: <code>{success.password}</code>
              </p>
              <p className="muted-text" style={{ margin: '0.35rem 0 0' }}>
                Send these login details to the staff member — Supabase does not email a password when
                creating a user this way.
              </p>
            </div>
            <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button
                className="btn btn-primary"
                onClick={() => void navigator.clipboard?.writeText(`${success.email} / ${success.password}`).then(() => toast('Credentials copied.'))}
              >
                Copy credentials
              </button>
              <button className="btn" onClick={onClose}>Close</button>
            </div>
          </>
        ) : (
          <>
            <div className="field" style={{ marginBottom: '0.6rem' }}>
              <label htmlFor="invite-name">Full name</label>
              <input id="invite-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="field" style={{ marginBottom: '0.6rem' }}>
              <label htmlFor="invite-email">Email</label>
              <input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field" style={{ marginBottom: '0.6rem' }}>
              <label htmlFor="invite-password">Temporary password (min 8 chars)</label>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  id="invite-password"
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button className="btn btn-sm" onClick={() => setPassword(generatePassword())}>Generate password</button>
              </div>
            </div>
            <div className="field" style={{ marginBottom: '0.6rem' }}>
              <label>Role</label>
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLES_LIST.map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="field" style={{ marginBottom: '0.75rem' }}>
              <label>Phone (optional)</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {errorMsg && <p className="error-msg">{errorMsg}</p>}
            <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button
                className="btn btn-primary"
                onClick={() => void invite()}
                disabled={busy || !fullName.trim() || !email.includes('@') || !passwordValid}
              >
                {busy ? 'Creating…' : 'Create account'}
              </button>
              <button className="btn" onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
