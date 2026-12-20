import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Loading from '../ui/Loading';

/**
 * Role-based route guard (e.g., allowedRoles={['admin']}).
 */
export default function RoleRoute({ allowedRoles = [], fallbackPath = '/dashboard' }) {
  const { user, isAuthenticated, loading, sessionNotice } = useAuth();
  const location = useLocation();

  if (loading) {
    return <Loading fullScreen label="Checking permissions..." />;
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

  if (allowedRoles.length > 0 && !allowedRoles.includes(user?.role)) {
    return <Navigate to={fallbackPath} replace />;
  }

  return <Outlet />;
}
