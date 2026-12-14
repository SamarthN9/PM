import React from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { AdminAttemptDetailPage } from './pages/admin/AdminAttemptDetailPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminExamDetailPage } from './pages/admin/AdminExamDetailPage';
import { AdminExamsPage } from './pages/admin/AdminExamsPage';
import { AdminReviewsPage } from './pages/admin/AdminReviewsPage';
import { CandidateAppealsPage } from './pages/candidate/CandidateAppealsPage';
import { CandidateDashboardPage } from './pages/candidate/CandidateDashboardPage';
import { CandidateExamPage } from './pages/candidate/CandidateExamPage';
import type { Role } from './types/api';

function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="card" role="status">
        Checking session...
      </div>
    );
  }
  if (!user) return <LandingPage />;
  return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/candidate'} replace />;
}

function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="card" role="status">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== role) {
    return (
      <div className="card" role="alert">
        <h1>Permission Denied</h1>
        <p>
          Your account role ({user.role}) does not have permission to access this section.
        </p>
        <Link to={user.role === 'ADMIN' ? '/admin' : '/candidate'} className="btn btn-secondary">
          Return to Authorized Dashboard
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

export function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to={user.role === 'ADMIN' ? '/admin' : '/candidate'} replace />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route path="/" element={<HomeRoute />} />
      <Route path="/overview" element={<LandingPage />} />

      {/* Candidate routes */}
      <Route
        path="/candidate"
        element={
          <RequireRole role="CANDIDATE">
            <CandidateDashboardPage />
          </RequireRole>
        }
      />
      <Route
        path="/candidate/exams/:examId"
        element={
          <RequireRole role="CANDIDATE">
            <CandidateExamPage />
          </RequireRole>
        }
      />
      <Route
        path="/candidate/appeals"
        element={
          <RequireRole role="CANDIDATE">
            <CandidateAppealsPage />
          </RequireRole>
        }
      />

      {/* Administrator routes */}
      <Route
        path="/admin"
        element={
          <RequireRole role="ADMIN">
            <AdminDashboardPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams"
        element={
          <RequireRole role="ADMIN">
            <AdminExamsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/:examId"
        element={
          <RequireRole role="ADMIN">
            <AdminExamDetailPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/attempts/:attemptId"
        element={
          <RequireRole role="ADMIN">
            <AdminAttemptDetailPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/reviews"
        element={
          <RequireRole role="ADMIN">
            <AdminReviewsPage />
          </RequireRole>
        }
      />

      <Route path="*" element={<HomeRoute />} />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <AppRoutes />
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}
