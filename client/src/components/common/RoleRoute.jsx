import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Loading from '../ui/Loading';

/**
 * Role-based route guard foundation (e.g., allowedRoles={['admin']}).
 */
export default function RoleRoute({ allowedRoles = [], fallbackPath = '/dashboard' }) {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) {
    return <Loading fullScreen label="Checking permissions..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user?.role)) {
    return <Navigate to={fallbackPath} replace />;
  }

  return <Outlet />;
}
