import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Loading from '../ui/Loading';

/**
 * Route protection guard handling session hydration and expired-session redirects.
 */
export default function ProtectedRoute() {
  const { isAuthenticated, loading, sessionNotice } = useAuth();
  const location = useLocation();

  if (loading) {
    return <Loading fullScreen label="Verifying session..." />;
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{
          from: location,
          ...(sessionNotice ? { authNotice: sessionNotice } : {}),
        }}
        replace
      />
    );
  }

  return <Outlet />;
}
