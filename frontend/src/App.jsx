import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LeetCodeProvider } from './context/LeetCodeContext';
import { GitHubProvider } from './context/GitHubContext';
import { CodeforcesProvider } from './context/CodeforcesContext';
import { CodechefProvider } from './context/CodechefContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { NotFound } from './routes/NotFound';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { Shimmer } from './components/ui/Shimmer';

// Lazy-loaded Feature Routes for optimal code splitting & fast FCP/LCP
const LandingPage = lazy(() => import('./features/auth/LandingPage').then(m => ({ default: m.LandingPage })));
const Login = lazy(() => import('./features/auth/Login').then(m => ({ default: m.Login })));
const Register = lazy(() => import('./features/auth/Register').then(m => ({ default: m.Register })));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard').then(m => ({ default: m.Dashboard })));
const Analytics = lazy(() => import('./features/insights/Insights').then(m => ({ default: m.Analytics })));
const GitHubInsights = lazy(() => import('./features/github/GitHubInsights').then(m => ({ default: m.GitHubInsights })));
const ContestAnalysis = lazy(() => import('./features/contest/ContestAnalysis').then(m => ({ default: m.ContestAnalysis })));
const AICoach = lazy(() => import('./features/aicoach/AICoach').then(m => ({ default: m.AICoach })));
const FriendsLeaderboard = lazy(() => import('./features/profile/FriendsLeaderboard').then(m => ({ default: m.FriendsLeaderboard })));
const Settings = lazy(() => import('./features/profile/Settings').then(m => ({ default: m.Settings })));

// Loading placeholder while lazy route chunks download
const RouteFallback = () => (
  <div className="p-6 space-y-4 max-w-7xl mx-auto">
    <Shimmer className="h-10 w-64 rounded-lg" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <Shimmer className="h-32 rounded-xl" />
      <Shimmer className="h-32 rounded-xl" />
      <Shimmer className="h-32 rounded-xl" />
    </div>
    <Shimmer className="h-80 w-full rounded-2xl" />
  </div>
);

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />

              {/* Protected Routes */}
              <Route 
                element={
                  <ProtectedRoute>
                    <LeetCodeProvider>
                      <GitHubProvider>
                        <CodeforcesProvider>
                          <CodechefProvider>
                            <DashboardLayout />
                          </CodechefProvider>
                        </CodeforcesProvider>
                      </GitHubProvider>
                    </LeetCodeProvider>
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/github" element={<GitHubInsights />} />
                <Route path="/contest" element={<ContestAnalysis />} />
                <Route path="/coach" element={<AICoach />} />
                <Route path="/friends" element={<FriendsLeaderboard />} />
                <Route path="/settings" element={<Settings />} />
              </Route>

              {/* 404 Route */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
