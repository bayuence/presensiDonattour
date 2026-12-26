import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import { Loader2 } from 'lucide-react';

// Lazy load hanya halaman konten (bukan shell/layout)
const Dashboard = lazy(() => import('./pages/Dashboard'));
const ClockInOut = lazy(() => import('./pages/ClockInOut'));
const History = lazy(() => import('./pages/History'));
const Profile = lazy(() => import('./pages/Profile'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const DivisionManagement = lazy(() => import('./pages/admin/DivisionManagement'));
const LocationManagement = lazy(() => import('./pages/admin/LocationManagement'));
const ScheduleManagement = lazy(() => import('./pages/admin/ScheduleManagement'));
const OvertimeManagement = lazy(() => import('./pages/admin/OvertimeManagement'));
const DailyLateReport = lazy(() => import('./pages/admin/reports/DailyLateReport'));
const DailyAttendanceReport = lazy(() => import('./pages/admin/reports/DailyAttendanceReport'));
const MonthlyReport = lazy(() => import('./pages/admin/reports/MonthlyReport'));
const LeaveRequestPage = lazy(() => import('./pages/LeaveRequestPage'));
const LeaveApprovalManagement = lazy(() => import('./pages/admin/LeaveApprovalManagement'));
const ManualAttendanceInject = lazy(() => import('./pages/admin/ManualAttendanceInject'));
const AttendancePhotos = lazy(() => import('./pages/admin/AttendancePhotos'));
const AttendancePhotoCleanup = lazy(() => import('./pages/admin/AttendancePhotoCleanup'));
const LiveAttendance = lazy(() => import('./pages/LiveAttendance'));
const KontenAtur = lazy(() => import('./pages/admin/konten/KontenAtur'));
const KontenInput = lazy(() => import('./pages/admin/konten/KontenInput'));
const KontenRekap = lazy(() => import('./pages/admin/konten/KontenRekap'));
const KontenRekapPublic = lazy(() => import('./pages/KontenRekapPublic'));

import ErrorBoundary from './components/ErrorBoundary';

// Fallback ringan untuk transisi antar halaman
const PageLoader = () => (
  <div className="flex items-center justify-center h-48">
    <Loader2 size={24} className="animate-spin text-red-500" />
  </div>
);

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Router>
          <Routes>
          {/* Login tidak perlu Suspense — sudah ringan */}
          <Route path="/login" element={<Login />} />

          {/* Layout (shell) langsung render, konten dalam Suspense */}
          <Route path="/" element={<Layout />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={
              <Suspense fallback={<PageLoader />}>
                <Dashboard />
              </Suspense>
            } />
            <Route path="presensi" element={
              <Suspense fallback={<PageLoader />}>
                <ClockInOut />
              </Suspense>
            } />
            <Route path="history" element={
              <Suspense fallback={<PageLoader />}>
                <History />
              </Suspense>
            } />
            <Route path="profile" element={
              <Suspense fallback={<PageLoader />}>
                <Profile />
              </Suspense>
            } />
            <Route path="live-attendance" element={
              <Suspense fallback={<PageLoader />}>
                <LiveAttendance />
              </Suspense>
            } />
            <Route path="admin/users" element={
              <Suspense fallback={<PageLoader />}>
                <UserManagement />
              </Suspense>
            } />
            <Route path="admin/divisions" element={
              <Suspense fallback={<PageLoader />}>
                <DivisionManagement />
              </Suspense>
            } />
            <Route path="admin/locations" element={
              <Suspense fallback={<PageLoader />}>
                <LocationManagement />
              </Suspense>
            } />
            <Route path="admin/schedule" element={
              <Suspense fallback={<PageLoader />}>
                <ScheduleManagement />
              </Suspense>
            } />
            <Route path="admin/overtime" element={
              <Suspense fallback={<PageLoader />}>
                <OvertimeManagement />
              </Suspense>
            } />
            <Route path="admin/reports" element={<Navigate to="/admin/reports/late" replace />} />
            <Route path="admin/reports/late" element={
              <Suspense fallback={<PageLoader />}>
                <DailyLateReport />
              </Suspense>
            } />
            <Route path="admin/reports/daily" element={
              <Suspense fallback={<PageLoader />}>
                <DailyAttendanceReport />
              </Suspense>
            } />
            <Route path="admin/reports/monthly" element={
              <Suspense fallback={<PageLoader />}>
                <MonthlyReport />
              </Suspense>
            } />
            <Route path="pengajuan-izin" element={
              <Suspense fallback={<PageLoader />}>
                <LeaveRequestPage />
              </Suspense>
            } />
            <Route path="admin/leave-requests" element={
              <Suspense fallback={<PageLoader />}>
                <LeaveApprovalManagement />
              </Suspense>
            } />
            <Route path="admin/inject-attendance" element={
              <Suspense fallback={<PageLoader />}>
                <ManualAttendanceInject />
              </Suspense>
            } />
            <Route path="admin/attendance-photos" element={
              <Suspense fallback={<PageLoader />}>
                <AttendancePhotos />
              </Suspense>
            } />
            <Route path="admin/attendance-photos/cleanup" element={
              <Suspense fallback={<PageLoader />}>
                <AttendancePhotoCleanup />
              </Suspense>
            } />
            <Route path="admin/konten/atur" element={
              <Suspense fallback={<PageLoader />}>
                <KontenAtur />
              </Suspense>
            } />
            <Route path="admin/konten/input" element={
              <Suspense fallback={<PageLoader />}>
                <KontenInput />
              </Suspense>
            } />
            <Route path="admin/konten/rekap" element={
              <Suspense fallback={<PageLoader />}>
                <KontenRekap />
              </Suspense>
            } />
            <Route path="konten/rekap" element={
              <Suspense fallback={<PageLoader />}>
                <KontenRekapPublic />
              </Suspense>
            } />
          </Route>
        </Routes>
      </Router>
    </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
