import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from '../../components/auth/RequireAuth';
import { PORTALS } from '../../config/portals';
import { SYSADMIN } from '../../config/roles';
import SysadminLogin from './SysadminLogin';
// Form and section styles shared with the Management page.
import '../../components/management/management.css';
import '../../styles/shared.css';
import './sysadmin.css';

// The sys admin page is opened rarely; load it only when someone does.
const SysadminPage = lazy(() => import('./SysadminPage'));

const LOGIN_PATH = `${PORTALS.sysadmin.path}/login`;

/** The sys admin's own link (/sysadmin), with its own sign-in. */
export default function SysadminApp() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <RequireAuth roles={[SYSADMIN]} loginPath={LOGIN_PATH}>
            <Suspense fallback={<p className="menu-message">Loading…</p>}>
              <SysadminPage loginPath={LOGIN_PATH} />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route path="/login" element={<SysadminLogin />} />
      <Route path="*" element={<Navigate to={PORTALS.sysadmin.path} replace />} />
    </Routes>
  );
}
