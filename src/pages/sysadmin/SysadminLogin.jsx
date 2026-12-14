import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { sysadminLogin } from '../../api';
import { errorMessage } from '../../api/client';
import { clearSession, saveSession } from '../../api/session';
import PasswordInput from '../../components/management/PasswordInput';
import { useNotify } from '../../components/notifications/notification-context';
import { PORTALS } from '../../config/portals';
import { SYSADMIN } from '../../config/roles';
import { RESTAURANT } from '../../config/settings';
import { usePageTitle } from '../../hooks/usePageTitle';

/**
 * Sign-in for the sys admin link: the password alone. There is one sys
 * admin account, so no account name is asked for (or shown anywhere).
 */
export default function SysadminLogin() {
  const navigate = useNavigate();
  const notify = useNotify();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  usePageTitle(`${PORTALS.sysadmin.name} login`);

  // Arriving at a login screen means whatever session existed is finished.
  useEffect(() => { clearSession(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!password) {
      notify('Enter the password.', 'error');
      return;
    }
    setBusy(true);
    try {
      const data = await sysadminLogin(password);
      if (data.user?.role !== SYSADMIN) {
        notify('This page is for the sys admin account only.', 'error');
        return;
      }
      saveSession(data.token, data.user);
      navigate(PORTALS.sysadmin.path, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not sign in'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="sys-login mgmt-page">
      <form className="sys-login-card" onSubmit={submit} noValidate>
        <ShieldCheck className="sys-login-icon" size={36} aria-hidden="true" />
        <h1>{PORTALS.sysadmin.name}</h1>
        <p className="sys-login-sub">{RESTAURANT.name}</p>

        <div className="mgmt-field">
          <label htmlFor="sys-password">Password</label>
          <PasswordInput
            id="sys-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            placeholder="Password"
            autoComplete="current-password"
            autoFocus
          />
        </div>

        <button type="submit" className="mgmt-btn mgmt-btn-primary sys-login-btn" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
