import React, { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar, NavView } from './components/Navbar';
import { HomePage, IPracticeFilter } from './pages/HomePage';
import { PracticePage } from './pages/PracticePage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { PatternsPage } from './pages/PatternsPage';
import { AIPracticePage } from './pages/AIPracticePage';
import { AITutorPage } from './pages/AITutorPage';
import { api } from './services/api';

const clientSessionId =
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'gf_' + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);

function getInitialView(): NavView {
  const path = window.location.pathname;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  if (search.includes('session=') || hash.includes('session=')) return 'ai-practice';
  if (path === '/ai-tutor') return 'ai-tutor';
  if (path === '/ai-practice') return 'ai-practice';
  if (path === '/practice') return 'practice';
  if (path === '/bank') return 'bank';
  if (path === '/patterns') return 'patterns';
  return 'home';
}

export const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<NavView>(getInitialView);
  const [apiConnected, setApiConnected] = useState<boolean>(true);
  const [liveUsers, setLiveUsers] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [practiceFilter, setPracticeFilter] = useState<IPracticeFilter | null>(null);

  const handleNavigate = (view: NavView) => {
    setCurrentView(view);
    const path =
      view === 'ai-tutor'
        ? '/ai-tutor'
        : view === 'ai-practice'
        ? '/ai-practice'
        : view === 'practice'
        ? '/practice'
        : view === 'bank'
        ? '/bank'
        : view === 'patterns'
        ? '/patterns'
        : '/';
    const search = view === 'ai-practice' ? window.location.search : '';
    const target = path + search;
    if (window.location.pathname + window.location.search !== target) {
      window.history.pushState({}, '', target);
    }
  };

  const handleStartPracticeWithFilter = (filter?: IPracticeFilter | Record<string, any>) => {
    setPracticeFilter((filter as IPracticeFilter) ?? null);
    handleNavigate('practice');
  };

  useEffect(() => {
    const handlePopState = () => {
      setCurrentView(getInitialView());
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let isMounted = true;
    let lastPing = Date.now();

    const checkBackend = async () => {
      try {
        await api.getHealth();
        if (isMounted) setApiConnected(true);
      } catch (_) {
        if (isMounted) setApiConnected(false);
      }
    };
    checkBackend();

    const fetchInitialStats = async () => {
      try {
        const data = await api.getStats(clientSessionId);
        if (isMounted) {
          setLiveUsers(data.liveUsers ?? null);
        }
      } catch (_) {}
    };
    fetchInitialStats();

    const interval = window.setInterval(async () => {
      if (document.visibilityState === 'visible') {
        try {
          const stats = await api.sendHeartbeat(clientSessionId);
          if (isMounted && stats.liveUsers !== undefined) {
            setLiveUsers(stats.liveUsers);
          }
          lastPing = Date.now();
        } catch (_) {}
      }
    }, 25000);

    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible' && Date.now() - lastPing > 20000) {
        try {
          const stats = await api.sendHeartbeat(clientSessionId);
          if (isMounted && stats.liveUsers !== undefined) {
            setLiveUsers(stats.liveUsers);
          }
          lastPing = Date.now();
        } catch (_) {}
      }
    };

    const handleUnload = () => {
      api.sendLeaveBeacon(clientSessionId);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      handleUnload();
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-brand-500/30 selection:text-brand-200">
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        apiConnected={apiConnected}
        liveUsersCount={liveUsers ?? undefined}
        onSubmitQuizPrompt={() => setIsModalOpen(true)}
      />

      <main className="flex-grow flex flex-col min-w-0">
        <ErrorBoundary key={currentView}>
          {currentView === 'home' ? (
            <HomePage
              onStartAIPractice={() => handleNavigate('ai-practice')}
              onExploreQuestionBank={() => handleNavigate('bank')}
              onOpenAITutor={() => handleNavigate('ai-tutor')}
              onStartPracticeWithFilter={handleStartPracticeWithFilter}
            />
          ) : currentView === 'bank' ? (
            <QuestionBankPage onStartPracticeWithFilter={handleStartPracticeWithFilter} />
          ) : currentView === 'patterns' ? (
            <PatternsPage onNavigateToBank={() => handleNavigate('bank')} />
          ) : currentView === 'ai-practice' ? (
            <AIPracticePage onBackToHome={() => handleNavigate('home')} />
          ) : currentView === 'ai-tutor' ? (
            <AITutorPage onBackToHome={() => handleNavigate('home')} />
          ) : (
            <PracticePage
              onBackToHome={() => handleNavigate('home')}
              isModalOpen={isModalOpen}
              setIsModalOpen={setIsModalOpen}
              initialFilter={practiceFilter}
            />
          )}
        </ErrorBoundary>
      </main>

      <Footer />
    </div>
  );
};

export default App;
