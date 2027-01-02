import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Cpu,
  Terminal,
  Compass,
  Database,
  Layers,
  Zap,
  Brain,
  Flag,
  LogOut,
  ChevronDown,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  X,
  Pencil,
  Check,
} from 'lucide-react';
import { api, ApiError, IUserProfile, IAuthConfig } from '../services/api';
import { isDemoAccount } from '../utils/formatters';

export type NavView = 'home' | 'practice' | 'bank' | 'patterns' | 'ai-practice' | 'ai-tutor';

interface NavbarProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  apiConnected?: boolean;
  liveUsersCount?: number;
  onSubmitQuizPrompt?: () => void;
}

interface PendingAuthData {
  type: 'google' | 'demo';
  token?: string;
  credential?: string;
  email: string;
  picture: string;
  defaultGoogleName: string;
}

function decodeJwt(token: string) {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch (_) {
    return null;
  }
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  liveUsersCount: initialLiveUsersCount,
  onSubmitQuizPrompt,
}) => {
  const [liveUsersCount, setLiveUsersCount] = useState<number | null>(
    initialLiveUsersCount ?? null
  );

  // Authentication State
  const [user, setUser] = useState<IUserProfile | null>(() => api.getStoredUser());
  const [authConfig, setAuthConfig] = useState<IAuthConfig | null>(null);
  const [authConfigError, setAuthConfigError] = useState<string | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gsiStatus, setGsiStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');

  // Custom Username Selection Flow
  const [authStep, setAuthStep] = useState<'prompt' | 'choose-username'>('prompt');
  const [pendingAuth, setPendingAuth] = useState<PendingAuthData | null>(null);
  const [chosenUsername, setChosenUsername] = useState<string>('');

  // In-dropdown username editing
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  const [editNameError, setEditNameError] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const dropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const authInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    if (initialLiveUsersCount !== undefined && initialLiveUsersCount !== null) {
      setLiveUsersCount(initialLiveUsersCount);
    }
  }, [initialLiveUsersCount]);

  const loadAuthConfig = useCallback(async () => {
    setIsLoadingConfig(true);
    setAuthConfigError(null);
    try {
      const config = await api.getAuthConfig();
      setAuthConfig(config);
    } catch (_) {
      setAuthConfigError('Unable to reach authentication config. You can retry or continue with a demo session.');
    } finally {
      setIsLoadingConfig(false);
    }
  }, []);

  // Validate session on mount & fetch auth config (ONLY clear token on HTTP 401!)
  useEffect(() => {
    loadAuthConfig();

    const validateSession = async () => {
      const token = api.getStoredAuthToken();
      if (!token) return;
      try {
        const res = await api.getAuthMe(token);
        if (res?.success && res.user) {
          setUser(res.user);
          api.setStoredAuth(token, res.user);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          api.clearStoredAuth();
          setUser(null);
        }
      }
    };
    validateSession();
  }, [loadAuthConfig]);

  // Reset modal step & restore focus when modal closes
  const closeModal = useCallback(() => {
    setIsAuthModalOpen(false);
    setAuthStep('prompt');
    setPendingAuth(null);
    setChosenUsername('');
    setAuthError(null);
    setGsiStatus('idle');
    setTimeout(() => {
      lastFocusedRef.current?.focus();
    }, 0);
  }, []);

  const openModal = () => {
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    setAuthError(null);
    setIsAuthModalOpen(true);
    if (!authConfig && !isLoadingConfig) {
      loadAuthConfig();
    }
  };

  // Click outside & Escape listener for dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
        setIsEditingName(false);
        setEditNameError(null);
      }
    };
    const handleDropdownKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDropdownOpen && !isAuthModalOpen) {
        if (isEditingName) {
          setIsEditingName(false);
          setEditNameError(null);
        } else {
          setIsDropdownOpen(false);
          dropdownTriggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleDropdownKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleDropdownKey);
    };
  }, [isDropdownOpen, isEditingName, isAuthModalOpen]);

  // Modal accessibility: Escape close, focus move & simple Tab focus trap
  useEffect(() => {
    if (!isAuthModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      const container = modalRef.current;
      if (!container) return;
      const focusable = container.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (authStep === 'choose-username') {
        const input = container.querySelector<HTMLInputElement>('input');
        (input || focusable[0])?.focus();
      } else {
        focusable[0]?.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAuthModalOpen, authStep, closeModal]);

  // Initialize Google Identity Services with retry polling & responsive button width
  useEffect(() => {
    if (!isAuthModalOpen || authStep !== 'prompt' || !authConfig?.configured) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 20;
    let pollTimer: number | undefined;

    setGsiStatus('loading');

    const tryRenderGoogleButton = () => {
      if (cancelled) return;
      const google = (window as any).google;
      const container = googleBtnContainerRef.current;

      if (google?.accounts?.id && container) {
        const availableWidth = container.parentElement?.clientWidth || window.innerWidth - 96;
        const buttonWidth = Math.min(280, Math.max(200, Math.floor(availableWidth)));

        container.innerHTML = '';
        google.accounts.id.initialize({
          client_id: authConfig.googleClientId,
          callback: async (response: any) => {
            if (!response?.credential || authInFlightRef.current) return;
            authInFlightRef.current = true;
            setIsLoadingAuth(true);
            setAuthError(null);
            const payload = decodeJwt(response.credential);
            const defaultName = payload?.name || payload?.email?.split('@')[0] || 'GATE Student';

            try {
              const res = await api.loginWithGoogle(response.credential);
              if (!res?.success || !res.user || !res.token) {
                setAuthError(res?.error || 'Google sign in failed. Please try again.');
                return;
              }

              api.setStoredAuth(res.token, res.user);
              setUser(res.user);

              const shouldPromptUsername = Boolean(res.needsUsername ?? res.user.needsUsername);
              if (!shouldPromptUsername) {
                closeModal();
                return;
              }

              const resolvedDefaultName = res.user.name || defaultName;
              setPendingAuth({
                type: 'google',
                token: res.token,
                email: res.user.email || payload?.email || '',
                picture: res.user.picture || payload?.picture || '',
                defaultGoogleName: resolvedDefaultName,
              });
              setChosenUsername(resolvedDefaultName);
              setAuthStep('choose-username');
            } catch (err: any) {
              setAuthError(err?.message || 'Google sign in failed. Please try again.');
            } finally {
              authInFlightRef.current = false;
              setIsLoadingAuth(false);
            }
          },
        });
        google.accounts.id.renderButton(container, {
          theme: 'outline',
          size: 'large',
          type: 'standard',
          shape: 'pill',
          text: 'signin_with',
          logo_alignment: 'left',
          width: buttonWidth,
        });
        setGsiStatus('ready');
        return;
      }

      attempts += 1;
      if (attempts < maxAttempts) {
        pollTimer = window.setTimeout(tryRenderGoogleButton, 200);
      } else {
        setGsiStatus('unavailable');
      }
    };

    tryRenderGoogleButton();
    return () => {
      cancelled = true;
      if (pollTimer !== undefined) clearTimeout(pollTimer);
    };
  }, [isAuthModalOpen, authStep, authConfig]);

  const handleStartDemo = () => {
    setAuthError(null);
    const demoName = 'GATE CS Aspirant';
    setPendingAuth({
      type: 'demo',
      email: 'student@gateforge.ai',
      picture: '',
      defaultGoogleName: demoName,
    });
    setChosenUsername(demoName);
    setAuthStep('choose-username');
  };

  const trimmedChosenUsername = chosenUsername.trim();
  const isChosenUsernameValid =
    trimmedChosenUsername.length >= 2 && trimmedChosenUsername.length <= 50;

  const handleConfirmLogin = async (finalUsername: string) => {
    if (!pendingAuth) return;
    const username = (finalUsername || chosenUsername || pendingAuth.defaultGoogleName).trim();
    if (username.length < 2 || username.length > 50) {
      setAuthError('Username must be between 2 and 50 characters.');
      return;
    }

    setIsLoadingAuth(true);
    setAuthError(null);

    try {
      if (pendingAuth.type === 'google') {
        if (!pendingAuth.token) {
          setAuthError('Session token missing. Please close this dialog and sign in with Google again.');
          return;
        }
        const res = await api.updateProfile(pendingAuth.token, { name: username });
        if (res.success && res.user) {
          api.setStoredAuth(pendingAuth.token, res.user);
          setUser(res.user);
          closeModal();
        } else {
          setAuthError('Could not save your username. Please try again.');
        }
      } else {
        const res = await api.loginWithDemo(
          { name: username, email: pendingAuth.email, picture: '' },
          username
        );
        if (res.success && res.user) {
          const storedUser: IUserProfile = { ...res.user, isDemo: true };
          api.setStoredAuth(res.token, storedUser);
          setUser(storedUser);
          closeModal();
        } else {
          setAuthError(res.error || 'Sign in failed. Please try again.');
        }
      }
    } catch (err: any) {
      if (pendingAuth.type === 'google' && err instanceof ApiError && err.status === 401) {
        api.clearStoredAuth();
        setUser(null);
        setAuthError('Your session expired. Please close this dialog and sign in with Google again.');
      } else {
        setAuthError(err?.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const handleSaveEditedName = async () => {
    const token = api.getStoredAuthToken();
    const newName = editedName.trim();
    if (!token || !user) return;
    if (newName.length < 2 || newName.length > 50) {
      setEditNameError('Username must be between 2 and 50 characters.');
      return;
    }
    if (isSavingName) return;

    setIsSavingName(true);
    setEditNameError(null);
    try {
      const res = await api.updateProfile(token, { name: newName });
      if (res.success && res.user) {
        const updatedUser: IUserProfile = isDemoAccount(user)
          ? { ...res.user, isDemo: true }
          : res.user;
        setUser(updatedUser);
        api.setStoredAuth(token, updatedUser);
        setIsEditingName(false);
        setEditNameError(null);
      } else {
        setEditNameError('Could not update username. Please try again.');
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setEditNameError('Your session has expired. Please sign in again.');
      } else {
        setEditNameError(err?.message || 'Failed to save username. Please try again.');
      }
    } finally {
      setIsSavingName(false);
    }
  };

  const handleLogout = async () => {
    const token = api.getStoredAuthToken();
    if (token) {
      await api.logout(token);
    }
    api.clearStoredAuth();
    setUser(null);
    setIsDropdownOpen(false);
    setIsEditingName(false);
    setEditNameError(null);
  };

  const userIsDemo = isDemoAccount(user);

  return (
    <>
      <header className="sticky top-0 z-50 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between">
          {/* Logo and Brand */}
          <div
            onClick={() => onNavigate('home')}
            className="flex items-center space-x-2.5 sm:space-x-3 cursor-pointer group"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-brand-500/20 group-hover:scale-105 transition-transform">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-base sm:text-lg tracking-tight text-white font-sans whitespace-nowrap">
                  GATE<span className="text-brand-400">Forge</span>
                </span>
              </div>
            </div>
          </div>

          {/* Navigation & Presence & Auth */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Live Active Presence Badge (shown only when >= 3 live users) */}
            {liveUsersCount !== null && liveUsersCount >= 3 && (
              <div
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono shadow-sm transition-all hover:bg-emerald-500/15 whitespace-nowrap shrink-0"
                title="Current active live users on GATEForge"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                </span>
                <span className="font-bold text-emerald-400 font-mono tracking-tight text-xs">
                  {liveUsersCount}
                </span>
                <span className="text-slate-400 font-sans text-[11px] hidden xl:inline">online</span>
              </div>
            )}

            {/* Desktop Navigation Links */}
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800/90">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                aria-current={currentView === 'home' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'home'
                    ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Compass className="w-3.5 h-3.5" /></span>
                <span>Home</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('practice')}
                aria-current={currentView === 'practice' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'practice'
                    ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Terminal className="w-3.5 h-3.5" /></span>
                <span>Practice</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('bank')}
                aria-current={currentView === 'bank' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'bank'
                    ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Database className="w-3.5 h-3.5" /></span>
                <span>Bank</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('patterns')}
                aria-current={currentView === 'patterns' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'patterns'
                    ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Layers className="w-3.5 h-3.5" /></span>
                <span>Patterns</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('ai-practice')}
                aria-current={currentView === 'ai-practice' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'ai-practice'
                    ? 'bg-indigo-600/30 text-indigo-200 shadow-sm border border-indigo-500/40 font-semibold'
                    : 'text-slate-400 hover:text-indigo-300 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Zap className="w-3.5 h-3.5 text-indigo-400" /></span>
                <span>AI Practice</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('ai-tutor')}
                aria-current={currentView === 'ai-tutor' ? 'page' : undefined}
                className={`px-2 lg:px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                  currentView === 'ai-tutor'
                    ? 'bg-violet-600/30 text-violet-200 shadow-sm border border-violet-500/40 font-semibold'
                    : 'text-slate-400 hover:text-violet-300 hover:bg-slate-800/50'
                }`}
              >
                <span className="hidden lg:inline-flex shrink-0"><Brain className="w-3.5 h-3.5 text-violet-400" /></span>
                <span>AI Tutor</span>
              </button>
            </nav>

            {currentView === 'practice' && onSubmitQuizPrompt && (
              <button
                type="button"
                onClick={onSubmitQuizPrompt}
                className="px-2 sm:px-2.5 lg:px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 transition flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <Flag className="w-3.5 h-3.5 shrink-0 hidden sm:inline-block" />
                <span className="hidden lg:inline">Submit Quiz</span>
                <span className="lg:hidden">Submit</span>
              </button>
            )}

            {/* Authentication Pill / User Capsule */}
            <div className="relative shrink-0" ref={dropdownRef}>
              {user ? (
                <div>
                  <button
                    ref={dropdownTriggerRef}
                    type="button"
                    onClick={() =>
                      setIsDropdownOpen((prev) => {
                        const next = !prev;
                        if (!next) {
                          setIsEditingName(false);
                          setEditNameError(null);
                        }
                        return next;
                      })
                    }
                    aria-expanded={isDropdownOpen}
                    aria-haspopup="menu"
                    className="flex items-center space-x-1.5 sm:space-x-2 pl-1 pr-2 sm:pr-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 hover:border-slate-600 transition-all text-xs font-medium text-slate-200 shadow-sm cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                    title={user.name}
                  >
                    {user.picture ? (
                      <img
                        src={user.picture}
                        alt={user.name}
                        className="w-5 h-5 sm:w-6 sm:h-6 rounded-full object-cover border border-slate-700 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-tr from-brand-600 to-indigo-500 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                        {(user.name || 'G').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="max-w-[120px] sm:max-w-[140px] truncate hidden lg:inline font-sans font-semibold">
                      {user.name.split(' ')[0]}
                    </span>
                    <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>

                  {/* Profile Dropdown Menu */}
                  {isDropdownOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl z-50 p-3.5 text-xs transition-all backdrop-blur-lg"
                    >
                      <div className="flex items-center space-x-3 pb-3 border-b border-slate-800">
                        {user.picture ? (
                          <img
                            src={user.picture}
                            alt={user.name}
                            className="w-10 h-10 rounded-full object-cover border border-slate-700 flex-shrink-0"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-brand-600 to-indigo-500 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                            {(user.name || 'G').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-white truncate text-sm">{user.name}</p>
                          <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                        </div>
                      </div>

                      {/* Custom Username Inline Edit */}
                      <div className="pt-2 pb-1">
                        {isEditingName ? (
                          <div className="space-y-1.5">
                            <label
                              htmlFor="navbar-edit-username"
                              className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider"
                            >
                              Edit Username (2–50 chars)
                            </label>
                            <div className="flex items-center space-x-1.5">
                              <input
                                id="navbar-edit-username"
                                type="text"
                                value={editedName}
                                onChange={(e) => {
                                  setEditedName(e.target.value);
                                  if (editNameError) setEditNameError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditedName();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setIsEditingName(false);
                                    setEditNameError(null);
                                  }
                                }}
                                maxLength={50}
                                disabled={isSavingName}
                                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-slate-950 border border-brand-500/60 text-white text-xs outline-none focus:border-brand-400 disabled:opacity-60"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={handleSaveEditedName}
                                disabled={isSavingName || editedName.trim().length < 2 || editedName.trim().length > 50}
                                className="p-1.5 rounded-lg bg-brand-600 text-white hover:bg-brand-500 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                title="Save username"
                                aria-label="Save username"
                              >
                                {isSavingName ? (
                                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsEditingName(false);
                                  setEditNameError(null);
                                }}
                                disabled={isSavingName}
                                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer disabled:opacity-40"
                                title="Cancel"
                                aria-label="Cancel username edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {editNameError && (
                              <p className="text-[11px] text-rose-300 leading-snug" role="alert">
                                {editNameError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditedName(user.name);
                              setEditNameError(null);
                              setIsEditingName(true);
                            }}
                            className="w-full py-1 text-[11px] text-brand-400 hover:text-brand-300 flex items-center justify-between gap-2 transition cursor-pointer"
                          >
                            <span className="flex items-center space-x-1 min-w-0 flex-1">
                              <Pencil className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">
                                Handle: <strong className="text-slate-200">{user.name}</strong>
                              </span>
                            </span>
                            <span className="text-[10px] text-slate-400 underline flex-shrink-0">Change</span>
                          </button>
                        )}
                      </div>

                      {/* Account Type Badge (Truthful for Demo vs Google) */}
                      {userIsDemo ? (
                        <div className="my-2.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-between text-[11px] text-amber-300">
                          <span className="flex items-center space-x-1.5 font-medium">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                            <span>Demo Session</span>
                          </span>
                          <span className="text-[10px] font-mono text-amber-400/90">Guest</span>
                        </div>
                      ) : (
                        <div className="my-2.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-[11px] text-emerald-300">
                          <span className="flex items-center space-x-1.5 font-medium">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Google Verified</span>
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        </div>
                      )}

                      {/* User Stats Snippet */}
                      <div className="grid grid-cols-2 gap-2 my-2.5 p-2 bg-slate-950/60 rounded-xl border border-slate-800/80 text-center font-mono">
                        <div>
                          <p className="text-[10px] text-slate-400">Questions</p>
                          <p className="text-sm font-bold text-brand-300">
                            {user.stats?.questionsAttempted || 0}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400">Sessions</p>
                          <p className="text-sm font-bold text-indigo-300">
                            {user.stats?.sessionsCompleted || 0}
                          </p>
                        </div>
                      </div>

                      {/* Logout Action */}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full mt-1 px-3 py-2 rounded-xl text-rose-300 hover:bg-rose-500/10 hover:border-rose-500/30 border border-transparent transition-all flex items-center justify-center space-x-2 font-medium cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openModal}
                  className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-slate-600 transition-all text-xs font-semibold text-white shadow-sm cursor-pointer group"
                  title="Sign in"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Authentication Modal Dialog */}
      {isAuthModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl text-slate-100"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close sign in dialog"
              className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {authStep === 'prompt' ? (
              <>
                <div className="text-center mb-6">
                  <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-brand-500/20">
                    <Cpu className="w-6 h-6 text-white" />
                  </div>
                  <h3
                    id="auth-modal-title"
                    className="text-xl font-extrabold tracking-tight text-white font-sans"
                  >
                    Welcome to GATEForge
                  </h3>
                  <p className="text-xs text-slate-400 mt-1.5 max-w-xs mx-auto">
                    Sign in to save your practice history, synchronize progress across devices, and unlock AI diagnostic tracking.
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
                  >
                    {authError}
                  </div>
                )}

                {authConfigError && (
                  <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-2">
                    <span>{authConfigError}</span>
                    <button
                      type="button"
                      onClick={loadAuthConfig}
                      disabled={isLoadingConfig}
                      className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-mono text-[11px] flex-shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingConfig ? '...' : 'Retry'}
                    </button>
                  </div>
                )}

                {/* Google Sign In Container */}
                {authConfig?.configured && (
                  <div className="flex flex-col items-center justify-center my-4 w-full">
                    <div
                      ref={googleBtnContainerRef}
                      aria-disabled={isLoadingAuth}
                      className={`min-h-[44px] w-full flex items-center justify-center transition-opacity ${
                        isLoadingAuth ? 'opacity-40 pointer-events-none' : ''
                      }`}
                    />
                    {isLoadingAuth && (
                      <div className="mt-2.5 flex items-center space-x-2 text-xs text-brand-300 font-mono" role="status">
                        <div className="w-3.5 h-3.5 border-2 border-brand-400/30 border-t-brand-400 rounded-full animate-spin" />
                        <span>Verifying Google sign-in...</span>
                      </div>
                    )}
                    {!isLoadingAuth && gsiStatus === 'loading' && (
                      <p className="text-[11px] text-slate-400 font-mono mt-1.5">
                        Loading Google Sign-In...
                      </p>
                    )}
                    {!isLoadingAuth && gsiStatus === 'unavailable' && (
                      <p className="text-[11px] text-amber-300/90 mt-1.5 text-center">
                        Google Sign-In could not load (check network/ad blocker). You can still use the demo account below.
                      </p>
                    )}
                    <div className="relative w-full my-5 flex items-center justify-center">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-slate-800"></div>
                      </div>
                      <span className="relative px-3 bg-slate-900 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                        or continue with
                      </span>
                    </div>
                  </div>
                )}

                {/* 1-Click Demo / Guest Login */}
                <button
                  type="button"
                  onClick={handleStartDemo}
                  disabled={isLoadingAuth}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-lg shadow-brand-600/20 transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>Continue as GATE Aspirant (Demo Account)</span>
                </button>

                <p className="mt-4 text-[11px] text-center text-slate-500">
                  By continuing, you acknowledge GATEForge&apos;s focus on distraction-free GATE CS preparation.
                </p>
              </>
            ) : (
              <>
                <div className="text-center mb-5">
                  <div className="w-14 h-14 mx-auto mb-3 rounded-full overflow-hidden border-2 border-brand-500/40 p-0.5 bg-slate-800 shadow-lg shadow-brand-500/10">
                    {pendingAuth?.picture ? (
                      <img
                        src={pendingAuth.picture}
                        alt="Profile avatar"
                        className="w-full h-full rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center font-bold text-white text-lg">
                        {(trimmedChosenUsername || pendingAuth?.defaultGoogleName || 'G')
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                  </div>
                  <h3
                    id="auth-modal-title"
                    className="text-lg font-extrabold tracking-tight text-white font-sans"
                  >
                    Choose Your Username
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                    {pendingAuth?.type === 'google'
                      ? 'Your Google account name is pre-filled below. You can customize how your handle appears across GATEForge.'
                      : 'Choose the display name shown for your demo session across GATEForge.'}
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
                  >
                    {authError}
                  </div>
                )}

                <div className="space-y-4 mb-6">
                  <div>
                    <label
                      htmlFor="auth-choose-username"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Display Username (2–50 characters)
                    </label>
                    <div className="relative">
                      <input
                        id="auth-choose-username"
                        type="text"
                        value={chosenUsername}
                        onChange={(e) => {
                          setChosenUsername(e.target.value);
                          if (authError) setAuthError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isChosenUsernameValid && !isLoadingAuth) {
                            handleConfirmLogin(chosenUsername);
                          }
                        }}
                        placeholder="e.g. CS_Rank1, Aarav GATE"
                        maxLength={50}
                        className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 text-white text-sm font-sans transition-all outline-none"
                      />
                      {pendingAuth && chosenUsername !== pendingAuth.defaultGoogleName && (
                        <button
                          type="button"
                          onClick={() => setChosenUsername(pendingAuth.defaultGoogleName)}
                          className="absolute right-2.5 top-2.5 text-[11px] text-brand-400 hover:text-brand-300 transition font-mono cursor-pointer"
                          title="Reset to default name"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1.5 px-0.5">
                      <span className="truncate pr-2">
                        {pendingAuth?.type === 'google' ? 'Google Account: ' : 'Default: '}
                        <strong className="text-slate-300">{pendingAuth?.defaultGoogleName}</strong>
                      </span>
                      <span className="flex-shrink-0">{trimmedChosenUsername.length}/50</span>
                    </div>
                    {trimmedChosenUsername.length > 0 && trimmedChosenUsername.length < 2 && (
                      <p className="text-[11px] text-amber-300 mt-1 px-0.5">
                        Please enter at least 2 characters.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col space-y-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmLogin(chosenUsername)}
                    disabled={!isChosenUsernameValid || isLoadingAuth}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-lg shadow-brand-600/20 transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isLoadingAuth ? (
                      <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>Confirm &amp; Continue</span>
                      </>
                    )}
                  </button>

                  {pendingAuth && chosenUsername !== pendingAuth.defaultGoogleName && (
                    <button
                      type="button"
                      onClick={() => handleConfirmLogin(pendingAuth.defaultGoogleName)}
                      disabled={isLoadingAuth}
                      className="w-full py-2 px-4 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs font-medium transition cursor-pointer disabled:opacity-50"
                    >
                      Use {pendingAuth.type === 'google' ? 'Google Name' : 'Default Name'} ({pendingAuth.defaultGoogleName})
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/80 px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,0.5rem))] flex items-center justify-around shadow-2xl"
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-current={currentView === 'home' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'home' ? 'text-brand-400 font-bold bg-brand-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Compass className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">Home</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('practice')}
          aria-current={currentView === 'practice' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'practice' ? 'text-brand-400 font-bold bg-brand-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">Practice</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bank')}
          aria-current={currentView === 'bank' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'bank' ? 'text-brand-400 font-bold bg-brand-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Database className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">Bank</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('patterns')}
          aria-current={currentView === 'patterns' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'patterns' ? 'text-purple-400 font-bold bg-purple-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">Patterns</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ai-practice')}
          aria-current={currentView === 'ai-practice' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'ai-practice' ? 'text-indigo-400 font-bold bg-indigo-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">AI Quiz</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ai-tutor')}
          aria-current={currentView === 'ai-tutor' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 min-w-0 min-h-[44px] px-0.5 py-1 rounded-lg whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            currentView === 'ai-tutor' ? 'text-violet-400 font-bold bg-violet-500/10' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Brain className="w-4 h-4 shrink-0" />
          <span className="text-[10px] leading-none mt-1 font-medium tracking-tight">Tutor</span>
        </button>
      </nav>
    </>
  );
};
