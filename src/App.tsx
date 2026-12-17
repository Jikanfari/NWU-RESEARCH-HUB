import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase } from './lib/firebase';
import { apiRequest, getMemorySessionToken, setMemorySessionToken } from './lib/api';
import type { BootstrapData, RepositoryDocument, UserProfile } from './types/nwu';
import { Navbar, type ActiveRoute } from './components/Navbar';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { LandingView } from './components/LandingView';
import { RepositoryView } from './components/RepositoryView';
import { StudentWorkspaceView } from './components/StudentWorkspaceView';
import { SupervisorWorkspaceView } from './components/SupervisorWorkspaceView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AboutView } from './components/AboutView';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>('landing');
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [recentDocs, setRecentDocs] = useState<RepositoryDocument[]>([]);
  const [user, setUser] = useState<UserProfile | null>(null);

  // Auth modal state
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>('login');

  // Deep-link state
  const [repoSearchQuery, setRepoSearchQuery] = useState('');
  const [repoInitialDocId, setRepoInitialDocId] = useState<number | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);

  const loadBootstrap = async () => {
    try {
      const [boot, repo] = await Promise.all([
        apiRequest<BootstrapData>('/api/bootstrap'),
        apiRequest<{ documents: RepositoryDocument[] }>('/api/repository/documents?sort=newest'),
      ]);
      setBootstrap(boot);
      setRecentDocs(repo.documents);
    } catch (err) {
      console.error('Bootstrap error:', err);
    }
  };

  useEffect(() => {
    void loadBootstrap();

    // Handle private supervisor invitation query param if opened via ?invite=TOKEN
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite');
    if (inv) {
      setInviteToken(inv);
      setActiveRoute('supervisor');
    }

    // Listen to Firebase Auth state changes
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !getMemorySessionToken()) {
        void apiRequest<{ user: UserProfile }>('/api/auth/me', {}, true)
          .then((res) => setUser(res.user))
          .catch(() => undefined);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleOpenAuth = (mode: AuthModalMode = 'login') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const handleSignOut = async () => {
    setMemorySessionToken(null);
    await logOutFirebase().catch(() => undefined);
    setUser(null);
    setActiveRoute('landing');
  };

  const handleHeroSearch = (query: string) => {
    setRepoSearchQuery(query);
    setRepoInitialDocId(null);
    setActiveRoute('repository');
  };

  const handleOpenDocument = (docId: number) => {
    setRepoInitialDocId(docId);
    setActiveRoute('repository');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF9] text-slate-900">
      <Navbar
        activeRoute={activeRoute}
        onNavigate={(route) => {
          setActiveRoute(route);
          if (route !== 'repository') {
            setRepoInitialDocId(null);
          }
        }}
        user={user}
        onOpenAuth={(mode) => handleOpenAuth(mode)}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1">
        {activeRoute === 'landing' && (
          <LandingView
            bootstrap={bootstrap}
            recentDocs={recentDocs}
            onSearchSubmit={handleHeroSearch}
            onNavigate={setActiveRoute}
            onOpenDocument={handleOpenDocument}
            onSelectTopic={(topic) => {
              setRepoSearchQuery(topic);
              setRepoInitialDocId(null);
              setActiveRoute('repository');
            }}
          />
        )}

        {activeRoute === 'repository' && (
          <RepositoryView
            bootstrap={bootstrap}
            user={user}
            initialQuery={repoSearchQuery}
            initialDocId={repoInitialDocId}
            onRequireAuth={() => handleOpenAuth('login')}
            onRefreshBootstrap={() => void loadBootstrap()}
          />
        )}

        {activeRoute === 'student' && (
          <StudentWorkspaceView
            bootstrap={bootstrap}
            user={user}
            onRequireAuth={(mode) => handleOpenAuth(mode ?? 'login')}
          />
        )}

        {activeRoute === 'supervisor' && (
          <SupervisorWorkspaceView
            user={user}
            inviteToken={inviteToken}
            onRequireAuth={(mode) => handleOpenAuth(mode ?? 'login')}
            onInviteHandled={() => {
              setInviteToken(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
          />
        )}

        {activeRoute === 'admin' && (
          <AdminDashboardView
            bootstrap={bootstrap}
            user={user}
            onRefreshBootstrap={() => void loadBootstrap()}
          />
        )}

        {activeRoute === 'about' && <AboutView onNavigate={setActiveRoute} />}
      </main>

      <AuthModal
        isOpen={authOpen}
        initialMode={authMode}
        bootstrap={bootstrap}
        currentUser={user}
        inviteToken={inviteToken}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          void loadBootstrap();
        }}
      />
    </div>
  );
}
