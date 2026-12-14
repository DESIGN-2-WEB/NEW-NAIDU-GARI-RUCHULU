import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { login } from '../../api';
import { errorMessage } from '../../api/client';
import { clearSession, saveSession } from '../../api/session';
import PasswordInput from '../../components/management/PasswordInput';
import { useNotify } from '../../components/notifications/notification-context';
import { PORTALS } from '../../config/portals';
import { SYSADMIN } from '../../config/roles';
import { RESTAURANT } from '../../config/settings';
import { usePageTitle } from '../../hooks/usePageTitle';

/**
 * Sign-in for the sys admin link. The account name is typed, not picked
 * from a list, so the sys admin account is never shown to anyone.
 */
export default function SysadminLogin() {
  const navigate = useNavigate();
  const notify = useNotify();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  usePageTitle(`${PORTALS.sysadmin.name} login`);

  // Arriving at a login screen means whatever session existed is finished.
  useEffect(() => { clearSession(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!account.trim() || !password) {
      notify('Enter the account name and password.', 'error');
      return;
    }
    setBusy(true);
    try {
      const data = await login(account.trim(), password);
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
          <label htmlFor="sys-account">Account name or email</label>
          <input
            id="sys-account"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            autoComplete="username"
            disabled={busy}
            autoFocus
          />
        </div>
        <div className="mgmt-field">
          <label htmlFor="sys-password">Password</label>
          <PasswordInput
            id="sys-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            placeholder="Password"
          />
        </div>

        <button type="submit" className="mgmt-btn mgmt-btn-primary sys-login-btn" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
