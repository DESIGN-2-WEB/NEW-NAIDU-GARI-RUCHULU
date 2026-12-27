import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DatabaseBackup, FileSpreadsheet, KeyRound, LogOut, Power, Store, Users } from 'lucide-react';
import { logout } from '../../api';
import { clearSession, getUser } from '../../api/session';
import AccountTab from '../../components/management/AccountTab';
import RestaurantTab from '../../components/management/RestaurantTab';
import UsersTab from '../../components/management/UsersTab';
import { useNotify } from '../../components/notifications/notification-context';
import { PORTALS } from '../../config/portals';
import { RESTAURANT } from '../../config/settings';
import { usePageTitle } from '../../hooks/usePageTitle';
import BackupTab from './BackupTab';
import KillSwitchTab from './KillSwitchTab';
import ReportsTab from './ReportsTab';

const SECTIONS = [
  {
    id: 'users',
    label: 'Accounts',
    icon: Users,
    intro: 'Every account, admins included. View or set a password, add an account or delete one.',
  },
  {
    id: 'backup',
    label: 'Backup & restore',
    icon: DatabaseBackup,
    intro: 'Download a copy of everything (menu, categories, restaurant details, accounts and bills), or load one back.',
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: FileSpreadsheet,
    intro: 'Pick a date range and download the sales report as an Excel file.',
  },
  {
    id: 'restaurant',
    label: 'Restaurant details',
    icon: Store,
    intro: 'Name, owner, address, phone numbers and GST number shown on the login page and every bill.',
  },
  {
    id: 'killswitch',
    label: 'Kill switch',
    icon: Power,
    intro: 'Shut every admin and cashier out of the billing portal at once, and let them back in.',
  },
  {
    id: 'account',
    label: 'My password',
    icon: KeyRound,
    intro: 'Change the password of the sys admin account.',
  },
];

/** /sysadmin: accounts and passwords, backup, reports and settings. */
export default function SysadminPage({ loginPath }) {
  const navigate = useNavigate();
  const notify = useNotify();
  const user = getUser() || {};
  const [params, setParams] = useSearchParams();
  const active = SECTIONS.find((s) => s.id === params.get('section')) || SECTIONS[0];
  const [busy, setBusy] = useState(false);
  usePageTitle(PORTALS.sysadmin.name);

  const open = (id) => {
    if (!busy) setParams({ section: id }, { replace: true });
  };

  const signOut = useCallback(async () => {
    try {
      await logout();
    } catch {
      /* the token is dropped below either way */
    } finally {
      clearSession();
      notify('Signed out.', 'info');
      navigate(loginPath, { replace: true });
    }
  }, [loginPath, navigate, notify]);

  return (
    <div className="page-shell mgmt-page">
      <header className="sys-header">
        <div>
          <div className="sys-header-title">{PORTALS.sysadmin.name}</div>
          <div className="sys-header-sub">{RESTAURANT.name} · signed in as {user.username}</div>
        </div>
        <button type="button" className="mgmt-btn" onClick={signOut} disabled={busy}>
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </header>

      <main className="mgmt-layout">
        <nav className="mgmt-nav" aria-label="Sys admin sections">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`mgmt-nav-item${active.id === id ? ' active' : ''}`}
              aria-current={active.id === id ? 'page' : undefined}
              onClick={() => open(id)}
              disabled={busy}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <section className="mgmt-panel" aria-labelledby="mgmt-panel-title">
          <header className="mgmt-panel-head">
            <h2 id="mgmt-panel-title">{active.label}</h2>
            <p>{active.intro}</p>
          </header>

          {active.id === 'users' && <UsersTab onBusy={setBusy} />}
          {active.id === 'backup' && <BackupTab onBusy={setBusy} />}
          {active.id === 'reports' && <ReportsTab onBusy={setBusy} />}
          {active.id === 'restaurant' && <RestaurantTab onBusy={setBusy} />}
          {active.id === 'killswitch' && <KillSwitchTab onBusy={setBusy} />}
          {active.id === 'account' && <AccountTab user={user} onBusy={setBusy} />}
        </section>
      </main>
    </div>
  );
}
