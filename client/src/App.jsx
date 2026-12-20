import { Route, Routes } from 'react-router-dom';
import PublicLayout from './layouts/PublicLayout';
import AuthLayout from './layouts/AuthLayout';
import DashboardLayout from './layouts/DashboardLayout';
import AdminLayout from './layouts/AdminLayout';
import ProtectedRoute from './components/common/ProtectedRoute';
import RoleRoute from './components/common/RoleRoute';
import ScrollToTop from './components/common/ScrollToTop';
import Container from './components/common/Container';
import SectionHeading from './components/common/SectionHeading';
import Button from './components/ui/Button';

import HomePage from './pages/public/HomePage';
import AboutPage from './pages/public/AboutPage';
import ServicesPage from './pages/public/ServicesPage';
import TrainersPage from './pages/public/TrainersPage';
import MembershipPage from './pages/public/MembershipPage';
import ContactPage from './pages/public/ContactPage';

import LoginPage from './pages/auth/LoginPage';
import SignupPage from './pages/auth/SignupPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';

import UserOverviewPage from './pages/user/UserOverviewPage';
import UserMembershipPage from './pages/user/UserMembershipPage';
import UserPaymentsPage from './pages/user/UserPaymentsPage';
import UserProfilePage from './pages/user/UserProfilePage';

import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminMembershipsPage from './pages/admin/AdminMembershipsPage';
import AdminPlansPage from './pages/admin/AdminPlansPage';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage';
import AdminEnquiriesPage from './pages/admin/AdminEnquiriesPage';

function NotFoundPage() {
  return (
    <section className="py-24 bg-surface">
      <Container className="flex flex-col items-start gap-6">
        <SectionHeading
          eyebrow="404"
          title="PAGE NOT"
          highlight="FOUND"
          subtitle="The page you are looking for does not exist or has been moved."
          as="h1"
          size="lg"
        />
        <Button to="/" variant="primary">
          Return Home
        </Button>
      </Container>
    </section>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
      {/* Public Website Routes */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/trainers" element={<TrainersPage />} />
        <Route path="/membership" element={<MembershipPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Authentication Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      </Route>

      {/* Protected User Dashboard Routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<UserOverviewPage />} />
          <Route path="membership" element={<UserMembershipPage />} />
          <Route path="payments" element={<UserPaymentsPage />} />
          <Route path="profile" element={<UserProfilePage />} />
        </Route>
      </Route>

      {/* Admin Role-Protected Routes */}
      <Route element={<RoleRoute allowedRoles={['admin']} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminOverviewPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="memberships" element={<AdminMembershipsPage />} />
          <Route path="plans" element={<AdminPlansPage />} />
          <Route path="payments" element={<AdminPaymentsPage />} />
          <Route path="enquiries" element={<AdminEnquiriesPage />} />
        </Route>
      </Route>
      </Routes>
    </>
  );
}
