import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Loading, PageHead } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HelpPage } from './pages/HelpPage';
import { LoginPage } from './pages/LoginPage';
import { AdminAttemptPage } from './pages/admin/AdminAttemptPage';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { AdminCandidatesPage } from './pages/admin/AdminCandidatesPage';
import { AdminExamPage } from './pages/admin/AdminExamPage';
import { AdminExamsPage } from './pages/admin/AdminExamsPage';
import { AdminNewExamPage } from './pages/admin/AdminNewExamPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminReviewPage } from './pages/admin/AdminReviewPage';
import { AdminReviewsPage } from './pages/admin/AdminReviewsPage';
import { CandidateAppealsPage } from './pages/candidate/CandidateAppealsPage';
import { CandidateExamPage } from './pages/candidate/CandidateExamPage';
import { CandidateHomePage } from './pages/candidate/CandidateHomePage';
import type { Role } from './types/api';

// Kept out of the main bundle: candidates sitting an exam never download the 3D code.
const LandingPage = lazy(() => import('./landing/LandingPage').then((m) => ({ default: m.LandingPage })));

const homeFor = (role: Role) => (role === 'ADMIN' ? '/admin' : '/candidate');

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Loading>Checking if you are signed in…</Loading>;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return (
    <Suspense fallback={<Loading>Opening ProctorX…</Loading>}>
      <LandingPage />
    </Suspense>
  );
}

function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading>Checking if you are signed in…</Loading>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) {
    return (
      <div className="page" role="alert">
        <PageHead title="This page is not for your account" />
        <Link to={homeFor(user.role)} className="btn">
          Go to my home page
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="page">
      <PageHead title="We could not find that page" intro="The address may be mistyped or out of date." />
      <Link to="/" className="btn">
        Go to the home page
      </Link>
    </div>
  );
}

const CANDIDATE_ROUTES: Array<[string, React.ReactElement]> = [
  ['/candidate', <CandidateHomePage />],
  ['/candidate/exams/:examId', <CandidateExamPage />],
  ['/candidate/appeals', <CandidateAppealsPage />]
];

const ADMIN_ROUTES: Array<[string, React.ReactElement]> = [
  ['/admin', <AdminOverviewPage />],
  ['/admin/exams', <AdminExamsPage />],
  ['/admin/exams/new', <AdminNewExamPage />],
  ['/admin/exams/:examId', <AdminExamPage />],
  ['/admin/attempts/:attemptId', <AdminAttemptPage />],
  ['/admin/candidates', <AdminCandidatesPage />],
  ['/admin/reviews', <AdminReviewsPage />],
  ['/admin/reviews/:flagId', <AdminReviewPage />],
  ['/admin/audit', <AdminAuditPage />]
];

export function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={user ? <Navigate to={homeFor(user.role)} replace /> : <LoginPage />} />
      <Route path="/help" element={<HelpPage />} />
      {CANDIDATE_ROUTES.map(([path, page]) => (
        <Route key={path} path={path} element={<RequireRole role="CANDIDATE">{page}</RequireRole>} />
      ))}
      {ADMIN_ROUTES.map(([path, page]) => (
        <Route key={path} path={path} element={<RequireRole role="ADMIN">{page}</RequireRole>} />
      ))}
      <Route path="*" element={<NotFound />} />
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
