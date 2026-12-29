import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import Navbar from './components/Navbar';
import ProfileModal from './components/ProfileModal';
import ErrorBoundary from './components/ErrorBoundary';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { closeAllTrackedDocWindows } from './utils/docWindowTracker';
import './App.css';

// Code-split heavy page views with auto-retry and cache-bust recovery
const PrisonerSurveyHome = lazyWithRetry(() => import('./pages/PrisonerSurveyHome'));
const NewPrisonerSurveyHome = lazyWithRetry(() => import('./pages/NewPrisonerSurveyHome'));
const AdvocateSurveyHome = lazyWithRetry(() => import('./pages/AdvocateSurveyHome'));
const WebReviewHome = lazyWithRetry(() => import('./pages/WebReviewHome'));
const RaastaFunctionHome = lazyWithRetry(() => import('./pages/RaastaFunctionHome'));
const WorkRoleHome = lazyWithRetry(() => import('./pages/WorkRoleHome'));
const DocStoreHome = lazyWithRetry(() => import('./pages/DocStoreHome'));
const PassMsHome = lazyWithRetry(() => import('./pages/PassMsHome'));
const OneToOneChatHome = lazyWithRetry(() => import('./pages/OneToOneChatHome'));
const OpsHome = lazyWithRetry(() => import('./pages/OpsHome'));
const InvestmentHome = lazyWithRetry(() => import('./pages/InvestmentHome'));
const ApiHome = lazyWithRetry(() => import('./pages/ApiHome'));

const TEN_MIN_MS = 10 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function getSavedAutoLogoutMode() {
  try {
    return localStorage.getItem('survey_fast_logout_10m') !== 'false';
  } catch {
    return true;
  }
}

export default function App() {
  const [fastAutoLogout, setFastAutoLogout] = useState(getSavedAutoLogoutMode);
  const inactivityTimeoutMs = fastAutoLogout ? TEN_MIN_MS : ONE_HOUR_MS;

  const [user, setUser] = useState(() => {
    // Check if session expired during tab close / idle
    const lastActive = sessionStorage.getItem('survey_last_active');
    const initialTimeout = getSavedAutoLogoutMode() ? TEN_MIN_MS : ONE_HOUR_MS;
    if (lastActive && Date.now() - Number(lastActive) > initialTimeout) {
      sessionStorage.clear();
      localStorage.removeItem('survey_user');
      localStorage.removeItem('sarve_user');
      return null;
    }

    const saved = localStorage.getItem('survey_user') || localStorage.getItem('sarve_user');
    if (!saved) return null;
    try {
      const parsed = JSON.parse(saved);
      if (parsed && (parsed.username === 'sarve' || parsed.username === 'meet')) {
        return { ...parsed, username: 'meet' };
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });

  // Remember current screen across page reloads
  const [currentScreen, setCurrentScreen] = useState(() => {
    return localStorage.getItem('survey_current_screen') || localStorage.getItem('sarve_current_screen') || 'dashboard';
  });
  const [toastMessage, setToastMessage] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(() => (getSavedAutoLogoutMode() ? 600 : 3600));
  const lastActiveRef = useRef(Date.now());

  // Clean up any legacy offline cache data keys from browser localStorage
  useEffect(() => {
    const legacyKeys = [
      'local_survey_answers_map',
      'local_advocate_survey_answers_map',
      'survey_questions_list',
      'advocate_questions_list',
      'survey_questions_remarks_map',
      'advocate_questions_remarks_map',
      'advocate_types_list',
      'case_types_list',
      'court_types_list'
    ];
    legacyKeys.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
    });
  }, []);

  const navigateTo = (screen) => {
    setCurrentScreen(screen);
    try {
      localStorage.setItem('survey_current_screen', screen);
    } catch (e) {}
  };

  const handleLoginSuccess = (userData) => {
    const updatedUser = { ...userData, username: userData?.username || 'meet' };
    lastActiveRef.current = Date.now();
    try {
      sessionStorage.setItem('survey_last_active', String(Date.now()));
      localStorage.setItem('survey_user', JSON.stringify(updatedUser));
    } catch (e) {}
    setUser(updatedUser);
    navigateTo('dashboard');
  };

  const handleLogout = useCallback((reason = '') => {
    closeAllTrackedDocWindows();
    setShowProfileModal(false);
    setUser(null);
    try {
      localStorage.removeItem('survey_user');
      localStorage.removeItem('sarve_user');
      localStorage.removeItem('survey_current_screen');
      localStorage.removeItem('sarve_current_screen');
      sessionStorage.removeItem('survey_last_active');
    } catch (e) {}
    setCurrentScreen('dashboard');

    if (reason === 'inactivity') {
      const label = fastAutoLogout ? '10 minutes' : '1 hour';
      setToastMessage(`Aap ${label} tak inactive the, isliye system ne security ke liye auto-logout kar diya hai. Kripya dobara login karein.`);
      setTimeout(() => setToastMessage(''), 7000);
    }
  }, [fastAutoLogout]);

  // Inactivity Auto-Logout Tracking (10 min when ON, 1 hour when OFF)
  useEffect(() => {
    if (!user) return;

    lastActiveRef.current = Date.now();
    setRemainingSeconds(Math.ceil(inactivityTimeoutMs / 1000));
    try {
      sessionStorage.setItem('survey_last_active', String(Date.now()));
    } catch (e) {}

    const checkInactivity = () => {
      const elapsed = Date.now() - lastActiveRef.current;
      const leftMs = Math.max(0, inactivityTimeoutMs - elapsed);
      setRemainingSeconds(Math.ceil(leftMs / 1000));
      if (elapsed >= inactivityTimeoutMs) {
        handleLogout('inactivity');
      }
    };

    const updateActivity = () => {
      const now = Date.now();
      if (now - lastActiveRef.current < 400) return;
      lastActiveRef.current = now;
      setRemainingSeconds(Math.ceil(inactivityTimeoutMs / 1000));
      try {
        sessionStorage.setItem('survey_last_active', String(now));
      } catch (e) {}
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach((evt) => window.addEventListener(evt, updateActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', checkInactivity);

    const intervalId = setInterval(checkInactivity, 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, updateActivity));
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', checkInactivity);
      clearInterval(intervalId);
    };
  }, [user, handleLogout, inactivityTimeoutMs]);

  const toggleAutoLogoutMode = () => {
    setFastAutoLogout((prev) => {
      const next = !prev;
      const nextMs = next ? TEN_MIN_MS : ONE_HOUR_MS;
      lastActiveRef.current = Date.now();
      setRemainingSeconds(Math.ceil(nextMs / 1000));
      try {
        localStorage.setItem('survey_fast_logout_10m', String(next));
        sessionStorage.setItem('survey_last_active', String(Date.now()));
      } catch (e) {}
      setToastMessage(next ? 'Auto-logout ON: 10 minutes inactivity' : 'Auto-logout OFF: 1 hour inactivity');
      setTimeout(() => setToastMessage(''), 3000);
      return next;
    });
  };

  const handleSelectDashboardOption = (optionId) => {
    const validScreens = [
      'prisoner',
      'new_prisoner',
      'advocate',
      'web_review',
      'raasta',
      'work_role',
      'doc_store',
      'pass_ms',
      'one_to_one',
      'ops',
      'investment',
      'api'
    ];
    if (validScreens.includes(optionId)) {
      navigateTo(optionId);
    } else {
      navigateTo('dashboard');
    }
  };

  if (!user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="app-container">
      {/* Global Top Navbar */}
      <Navbar
        user={user}
        currentScreen={currentScreen}
        onLogout={handleLogout}
        onHomeClick={() => navigateTo('dashboard')}
        onNavigateModule={navigateTo}
        onProfileClick={() => setShowProfileModal(true)}
        fastAutoLogout={fastAutoLogout}
        remainingSeconds={remainingSeconds}
        onToggleAutoLogout={toggleAutoLogoutMode}
      />

      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={user}
        onUpdateUser={(updatedUser) => {
          setUser(updatedUser);
          try {
            localStorage.setItem('survey_user', JSON.stringify(updatedUser));
          } catch (e) {}
          setToastMessage('Profile (Username / Password) successfully update ho gaya!');
          setTimeout(() => setToastMessage(''), 4000);
        }}
      />

      {/* Optional Toast Notification */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '76px',
          right: '24px',
          background: '#1E293B',
          color: '#FFFFFF',
          padding: '14px 20px',
          borderRadius: '12px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
          zIndex: 999,
          maxWidth: '420px',
          fontSize: '13.5px',
          lineHeight: '1.4',
          border: '1px solid rgba(255,255,255,0.1)',
          animation: 'slideUp 0.2s ease-out'
        }}>
          {toastMessage}
        </div>
      )}

      {/* Main Pages */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Suspense fallback={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh', flexDirection: 'column', gap: '14px', color: '#64748B' }}>
            <div style={{ width: '36px', height: '36px', border: '3.5px solid #E2E8F0', borderTopColor: '#2563EB', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            <span style={{ fontSize: '13.5px', fontWeight: 600 }}>Loading module...</span>
          </div>
        }>
          {currentScreen === 'dashboard' && (
            <DashboardPage onSelectOption={handleSelectDashboardOption} />
          )}

          {currentScreen === 'prisoner' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <PrisonerSurveyHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'new_prisoner' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <NewPrisonerSurveyHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'advocate' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <AdvocateSurveyHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'web_review' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <WebReviewHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'raasta' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <RaastaFunctionHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'work_role' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <WorkRoleHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'doc_store' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <DocStoreHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'pass_ms' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <PassMsHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'one_to_one' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <OneToOneChatHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'ops' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <OpsHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'investment' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <InvestmentHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}

          {currentScreen === 'api' && (
            <ErrorBoundary onBackToDashboard={() => navigateTo('dashboard')}>
              <ApiHome onBackToDashboard={() => navigateTo('dashboard')} />
            </ErrorBoundary>
          )}
        </Suspense>
      </main>
    </div>
  );
}
