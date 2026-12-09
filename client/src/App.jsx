import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Account from './pages/Account.jsx';
import OwnerDashboard from './pages/OwnerDashboard.jsx';
import StaffDashboard from './pages/StaffDashboard.jsx';
import ChoosePlan from './pages/ChoosePlan.jsx';
import CustomerJoin from './pages/CustomerJoin.jsx';
import CustomerToken from './pages/CustomerToken.jsx';
import AdminLogin from './pages/AdminLogin.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext.jsx';
import CommandPalette from './components/CommandPalette.jsx';

function ScrollToHash() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function Protected({ children, allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="grid min-h-[60vh] place-items-center text-slate-500">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent mb-2" />
          <p className="text-xs">Loading session…</p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === 'owner' ? '/dashboard' : '/staff'} replace />;
  }
  return children;
}

function AdminProtected({ children }) {
  const { admin, loading } = useAdminAuth();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 text-slate-500">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent mb-2" />
          <p className="text-xs">Verifying administrator session…</p>
        </div>
      </div>
    );
  }
  if (!admin) return <Navigate to="/admin/login" replace />;
  return children;
}

export default function App() {
  const location = useLocation();
  // Don't show public marketing navbar/footer on customer screens or isolated admin panel
  const isCustomerScreen = location.pathname.startsWith('/token/') || location.pathname.startsWith('/queue/');
  const isAdminScreen = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const hideMarketingChrome = isCustomerScreen || isAdminScreen;

  return (
    <AdminAuthProvider>
      <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
        <ScrollToHash />
        <CommandPalette />
        {!hideMarketingChrome && <Navbar />}
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/account" element={<Protected><Account /></Protected>} />
            <Route
              path="/choose-plan"
              element={
                <Protected allowedRoles={['owner']}>
                  <ChoosePlan />
                </Protected>
              }
            />
            <Route
              path="/dashboard"
              element={
                <Protected allowedRoles={['owner']}>
                  <OwnerDashboard />
                </Protected>
              }
            />
            <Route
              path="/staff"
              element={
                <Protected allowedRoles={['owner', 'staff']}>
                  <StaffDashboard />
                </Protected>
              }
            />

            {/* Platform Admin Panel (Isolated authentication & layout) */}
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route
              path="/admin"
              element={
                <AdminProtected>
                  <AdminDashboard />
                </AdminProtected>
              }
            />

            {/* Public Customer Queue System (No authentication required) */}
            <Route path="/queue/:queueId" element={<CustomerJoin />} />
            <Route path="/token/:tokenId" element={<CustomerToken />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        {!hideMarketingChrome && <Footer />}
      </div>
    </AdminAuthProvider>
  );
}
