import {
  ApiResponse,
  IAnswerEvaluation,
  IQuestion,
  IAIPracticeConfig,
  IAIPracticeGenerateResponse,
  IAIPracticeSessionConfig,
  IAIPracticeSessionCreateResponse,
  IAIPracticeSessionSubmitResponse,
} from '../types/question';

export class ApiError extends Error {
  status?: number;
  code?: string;
  data?: any;

  constructor(message: string, options?: { status?: number; code?: string; data?: any }) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.code = options?.code;
    this.data = options?.data;
  }
}

export const getApiBaseUrl = (): string => {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const isLocalDev =
      import.meta.env.DEV ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]';

    // 1. Query parameter override (?api=http://localhost:5000) — restricted to local/dev environments
    if (isLocalDev) {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const apiParam = urlParams.get('api') || urlParams.get('backend');
        if (apiParam) {
          return apiParam.replace(/\/+$/, '');
        }
      } catch (_) {}
    }

    // 2. Global window override
    if ((window as any).__API_BASE__) {
      return ((window as any).__API_BASE__ as string).replace(/\/+$/, '');
    }

    if (window.location.protocol === 'file:') {
      return 'http://localhost:5000';
    }
  }
  const envUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (
    envUrl &&
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(envUrl) &&
    !import.meta.env.DEV
  ) {
    return '';
  }
  return envUrl;
};

const PRESENCE_STORAGE_KEY = 'gateforge_presence_id';
let inMemoryPresenceId: string | null = null;

function generatePresenceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'gf_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

/**
 * Returns a persistent browser-wide presence ID backed by localStorage so
 * refreshing or opening multiple tabs in the same browser counts as 1 live user.
 */
export function getOrCreateClientSessionId(): string {
  if (typeof window === 'undefined') {
    if (!inMemoryPresenceId) inMemoryPresenceId = generatePresenceId();
    return inMemoryPresenceId;
  }

  try {
    const existing = window.localStorage.getItem(PRESENCE_STORAGE_KEY);
    if (existing && existing.length >= 8 && existing.length <= 128) {
      inMemoryPresenceId = existing;
      return existing;
    }
    const fresh = inMemoryPresenceId || generatePresenceId();
    window.localStorage.setItem(PRESENCE_STORAGE_KEY, fresh);
    inMemoryPresenceId = fresh;
    return fresh;
  } catch (_) {
    if (!inMemoryPresenceId) inMemoryPresenceId = generatePresenceId();
    return inMemoryPresenceId;
  }
}

export interface IQuestionFilter {
  subject?: string;
  topic?: string;
  subtopic?: string;
  year?: number | string;
  questionType?: string;
  difficulty?: string;
  sourceType?: string;
  concept?: string;
  reasoningType?: string;
  search?: string;
}

export interface IPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface IPaginatedResult<T> {
  success: boolean;
  data: T[];
  pagination: IPagination;
}

export interface IImportSummary {
  total: number;
  valid: number;
  imported: number;
  duplicates: number;
  failed: number;
  errors: Array<{ index: number; id?: string; errors: string[]; snippet?: string }>;
  duplicateDetails: Array<{ index: number; id?: string; reason: string; snippet?: string }>;
}

class ApiService {
  private getBaseUrl(): string {
    return getApiBaseUrl();
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = `${this.getBaseUrl()}${endpoint}`;
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options?.headers,
        },
      });

      const rawText = await response.text();
      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch (_) {}

      if (!response.ok) {
        const errorMessage =
          parsed?.error ||
          parsed?.message ||
          (response.status === 502 || response.status === 503 || response.status === 504
            ? 'The service is temporarily warming up or unavailable. Please wait a moment and try again.'
            : `HTTP error! status: ${response.status} (${response.statusText || 'Request failed'})`);
        throw new ApiError(errorMessage, {
          status: response.status,
          code: parsed?.code,
          data: parsed,
        });
      }

      if (parsed === null) {
        throw new ApiError('Received an invalid or empty response from the server. Please try again.', {
          status: response.status,
        });
      }

      return parsed as T;
    } catch (error) {
      console.error(`API Error on [${endpoint}]:`, error);
      throw error;
    }
  }

  async getQuestions(filter?: IQuestionFilter): Promise<IQuestion[]> {
    const params = new URLSearchParams();
    if (filter?.subject) params.append('subject', filter.subject);
    if (filter?.topic) params.append('topic', filter.topic);
    if (filter?.year) params.append('year', String(filter.year));
    if (filter?.questionType) params.append('questionType', filter.questionType);
    if (filter?.difficulty) params.append('difficulty', filter.difficulty);
    if (filter?.sourceType) params.append('sourceType', filter.sourceType);
    if (filter?.concept) params.append('concept', filter.concept);
    if (filter?.search) params.append('search', filter.search);

    const queryString = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request<ApiResponse<IQuestion[]>>(`/api/questions${queryString}`);
    return res.data || [];
  }

  async getPaginatedQuestions(
    filter?: IQuestionFilter,
    page = 1,
    limit = 20,
    includeAnswer = true
  ): Promise<IPaginatedResult<IQuestion>> {
    const params = new URLSearchParams();
    params.append('page', String(page));
    params.append('limit', String(limit));
    if (includeAnswer) params.append('includeAnswer', 'true');

    if (filter?.subject) params.append('subject', filter.subject);
    if (filter?.topic) params.append('topic', filter.topic);
    if (filter?.year) params.append('year', String(filter.year));
    if (filter?.questionType) params.append('questionType', filter.questionType);
    if (filter?.difficulty) params.append('difficulty', filter.difficulty);
    if (filter?.sourceType) params.append('sourceType', filter.sourceType);
    if (filter?.concept) params.append('concept', filter.concept);
    if (filter?.search) params.append('search', filter.search);

    return await this.request<IPaginatedResult<IQuestion>>(`/api/questions?${params.toString()}`);
  }

  async getQuestionById(id: string): Promise<IQuestion> {
    const res = await this.request<ApiResponse<IQuestion>>(`/api/questions/${encodeURIComponent(id)}`);
    if (!res.data) {
      throw new Error(`Question ${id} not found`);
    }
    return res.data;
  }

  async submitAnswer(
    questionId: string,
    answer: string | string[] | number
  ): Promise<IAnswerEvaluation> {
    const res = await this.request<ApiResponse<IAnswerEvaluation>>(
      `/api/questions/${encodeURIComponent(questionId)}/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer }),
      }
    );

    if (!res.data) {
      throw new Error('No evaluation data received');
    }
    return res.data;
  }

  async importBulkQuestions(questions: any[]): Promise<{
    success: boolean;
    message: string;
    summary: IImportSummary;
  }> {
    return await this.request('/api/questions/import', {
      method: 'POST',
      body: JSON.stringify({ questions }),
    });
  }

  async getTaxonomy(): Promise<{
    subjects: string[];
    questionTypes: string[];
    difficultyLevels: string[];
    sourceTypes: string[];
    reasoningTypes: string[];
  }> {
    const res = await this.request<{ success: boolean; data: any }>('/api/taxonomy');
    return res.data;
  }

  async getHealth(): Promise<{
    status: string;
    application: string;
    phase: number;
    database: string;
    questionCount: number;
  }> {
    return await this.request('/api/health');
  }

  async getStats(sessionId?: string): Promise<{
    totalQuestions: number;
    officialPyqs: number;
    analyzedQuestions: number;
    subjectsCovered: number;
    practiceModes: number;
    liveUsers?: number;
    uniqueVisitors?: number;
    peopleVisitedSoFar?: number;
    totalVisits?: number;
  }> {
    const url = sessionId ? `/api/stats?sessionId=${encodeURIComponent(sessionId)}` : '/api/stats';
    const headers = sessionId ? { 'x-session-id': sessionId } : undefined;
    const res = await this.request<{ success: boolean; data: any }>(url, {
      headers,
      cache: 'no-store',
    });
    return res.data;
  }

  async sendHeartbeat(sessionId: string): Promise<{
    liveUsers: number;
    peopleVisitedSoFar?: number;
    uniqueVisitors?: number;
    totalVisits?: number;
  }> {
    const res = await this.request<{ success: boolean; data: any }>('/api/stats/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
      headers: {
        'Content-Type': 'application/json',
        'x-session-id': sessionId,
      },
      cache: 'no-store',
    });
    return res.data;
  }

  sendLeaveBeacon(sessionId: string): void {
    try {
      const url = `${getApiBaseUrl()}/api/stats/leave`;
      const payload = JSON.stringify({ sessionId });
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(url, blob);
      } else if (typeof fetch !== 'undefined') {
        fetch(url, {
          method: 'POST',
          body: payload,
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
        }).catch(() => {});
      }
    } catch (_) {}
  }

  async reseed(): Promise<{ success: boolean; message: string }> {
    return await this.request('/api/questions/seed', { method: 'POST' });
  }

  async getTopics(subject?: string): Promise<string[]> {
    const params = subject ? `?subject=${encodeURIComponent(subject)}` : '';
    const res = await this.request<{ success: boolean; data: string[] }>(`/api/taxonomy/topics${params}`);
    return res.data || [];
  }

  async generatePracticeQuestion(config: IAIPracticeConfig): Promise<IAIPracticeGenerateResponse> {
    const payload: any = {
      subject: config.subject,
      difficulty: config.difficulty,
      questionType: config.questionType,
    };
    if (config.topic && config.topic !== 'Any Topic') {
      payload.topic = config.topic;
    }

    return await this.request<IAIPracticeGenerateResponse>('/api/ai/practice/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async submitPracticeAnswer(
    sessionQuestionId: string,
    answer: string | string[] | number
  ): Promise<IAnswerEvaluation> {
    const res = await this.request<{ success: boolean; sessionQuestionId: string; data: IAnswerEvaluation }>(
      `/api/ai/practice/${encodeURIComponent(sessionQuestionId)}/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer }),
      }
    );

    if (!res.data) {
      throw new Error('No evaluation data received for practice question');
    }
    return res.data;
  }

  async createPracticeSession(config: IAIPracticeSessionConfig): Promise<IAIPracticeSessionCreateResponse> {
    const payload: any = {
      subject: config.subject,
      difficulty: config.difficulty,
      questionType: config.questionType,
      questionCount: config.questionCount,
    };
    if (config.topic && config.topic !== 'Any Topic') {
      payload.topic = config.topic;
    }

    return await this.request<IAIPracticeSessionCreateResponse>('/api/ai/practice/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async submitPracticeSession(
    sessionId: string,
    answers: Record<string, any>
  ): Promise<IAIPracticeSessionSubmitResponse> {
    return await this.request<IAIPracticeSessionSubmitResponse>(
      `/api/ai/practice/session/${encodeURIComponent(sessionId)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }
    );
  }

  async getPracticeSession(sessionId: string): Promise<any> {
    return await this.request<any>(
      `/api/ai/practice/session/${encodeURIComponent(sessionId)}`,
      {
        method: 'GET',
      }
    );
  }

  async updatePracticeSessionProgress(
    sessionId: string,
    progress: { answers?: Record<string, any>; currentIndex?: number }
  ): Promise<any> {
    return await this.request<any>(
      `/api/ai/practice/session/${encodeURIComponent(sessionId)}/progress`,
      {
        method: 'PATCH',
        body: JSON.stringify(progress),
      }
    );
  }

  async askTutor(
    query: string,
    subject?: string,
    top_k = 3,
    options?: {
      signal?: AbortSignal;
      onRetry?: (nextAttempt: number, totalAttempts: number, reason: string) => void;
    }
  ): Promise<IAskResponse> {
    const payload: any = { query, top_k };
    if (subject && subject !== 'All Subjects') {
      payload.subject = subject;
    }

    const maxRetries = 2;
    const perAttemptTimeoutMs = 55000;
    let lastError: any = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (options?.signal?.aborted) {
        const abortErr = new DOMException('Request aborted', 'AbortError');
        throw abortErr;
      }

      const attemptController = new AbortController();
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, perAttemptTimeoutMs);

      const handleExternalAbort = () => attemptController.abort();
      options?.signal?.addEventListener('abort', handleExternalAbort, { once: true });

      try {
        const res = await fetch(`${this.getBaseUrl()}/api/tutor/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: attemptController.signal,
        });

        const rawText = await res.text();
        let errData: any = null;
        try {
          errData = rawText ? JSON.parse(rawText) : null;
        } catch (_) {}

        if (!res.ok) {
          const parsedData = errData || {};

          // Surface LLM unavailability immediately without hammering retries (preserves retrieved_references)
          if (parsedData.code === 'TUTOR_LLM_UNAVAILABLE') {
            throw new ApiError(
              parsedData.error ||
                parsedData.message ||
                'AI generation is temporarily unavailable, but related GATE questions were found below.',
              { status: res.status, code: parsedData.code, data: parsedData }
            );
          }

          // Transient cold-start / gateway errors
          const isWarmingUp =
            parsedData.code === 'TUTOR_SERVICE_WARMING_UP' ||
            ((res.status === 502 || res.status === 503) && !parsedData.error);
          const isGatewayTimeout = res.status === 504;

          if ((isWarmingUp && attempt < maxRetries) || (isGatewayTimeout && attempt < 1)) {
            const nextAttempt = attempt + 2;
            options?.onRetry?.(
              nextAttempt,
              maxRetries + 1,
              isGatewayTimeout ? 'timeout recovery' : 'service warming up'
            );
            await new Promise((resolve, reject) => {
              const delayTimer = setTimeout(resolve, (attempt + 1) * 3000);
              options?.signal?.addEventListener(
                'abort',
                () => {
                  clearTimeout(delayTimer);
                  reject(new DOMException('Request aborted', 'AbortError'));
                },
                { once: true }
              );
            });
            continue;
          }

          let msg = '';
          if (typeof parsedData.error === 'string') {
            msg = parsedData.error;
            if (parsedData.detail && typeof parsedData.detail === 'string' && !msg.includes(parsedData.detail)) {
              msg += ` (${parsedData.detail})`;
            }
          } else if (typeof parsedData?.error?.message === 'string') {
            msg = parsedData.error.message;
          } else if (typeof parsedData.message === 'string') {
            msg = parsedData.message;
          } else if (typeof parsedData.detail === 'string') {
            msg = parsedData.detail;
          } else if (Array.isArray(parsedData.detail) && parsedData.detail.length > 0) {
            const item = parsedData.detail[0];
            msg = typeof item === 'string' ? item : item.msg || JSON.stringify(item);
          } else if (res.status === 502 || res.status === 503 || res.status === 504) {
            msg = 'The AI Tutor service is temporarily warming up or unavailable. Please wait a moment and try again.';
          } else {
            msg = `AI Tutor request failed with HTTP ${res.status}`;
          }
          throw new ApiError(msg, { status: res.status, code: parsedData.code, data: parsedData });
        }

        if (!errData) {
          throw new ApiError('Received an empty response from the AI Tutor service. Please try again.', {
            status: res.status,
          });
        }

        return errData as IAskResponse;
      } catch (err: any) {
        if (options?.signal?.aborted) {
          throw err?.name === 'AbortError' ? err : new DOMException('Request aborted', 'AbortError');
        }
        if (timedOut) {
          throw new ApiError(
            'AI Tutor timed out waiting for a response. Please try again or narrow your question.',
            { status: 504, code: 'TUTOR_TIMEOUT' }
          );
        }
        if (err instanceof ApiError) {
          throw err;
        }
        lastError = err;
        const errMsg = (err?.message || '').toLowerCase();
        const canRetry =
          attempt < maxRetries &&
          (errMsg.includes('failed to fetch') || errMsg.includes('networkerror'));
        if (canRetry) {
          options?.onRetry?.(attempt + 2, maxRetries + 1, 'reconnecting');
          await new Promise((resolve, reject) => {
            const delayTimer = setTimeout(resolve, (attempt + 1) * 3000);
            options?.signal?.addEventListener(
              'abort',
              () => {
                clearTimeout(delayTimer);
                reject(new DOMException('Request aborted', 'AbortError'));
              },
              { once: true }
            );
          });
          continue;
        }
        throw err;
      } finally {
        clearTimeout(timeoutId);
        options?.signal?.removeEventListener('abort', handleExternalAbort);
      }
    }

    throw lastError || new ApiError('AI Tutor request failed');
  }

  async getTutorHealth(): Promise<ITutorHealth> {
    const res = await fetch(`${this.getBaseUrl()}/api/tutor/health`);
    if (!res.ok) throw new Error(`Tutor health check failed (${res.status})`);
    return await res.json();
  }

  async getTutorSubjects(): Promise<string[]> {
    try {
      const res = await fetch(`${this.getBaseUrl()}/api/tutor/subjects`);
      if (!res.ok) return [];
      return await res.json();
    } catch (_) {
      return [];
    }
  }

  // Authentication & Google Sign-In methods
  async getAuthConfig(): Promise<IAuthConfig> {
    const res = await this.request<{ success: boolean; data: IAuthConfig }>('/api/auth/config');
    return res.data;
  }

  async loginWithGoogle(credential: string, customUsername?: string): Promise<IAuthResult> {
    const body: { credential: string; customUsername?: string } = { credential };
    if (customUsername && customUsername.trim()) {
      body.customUsername = customUsername.trim();
    }
    return await this.request<IAuthResult>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async loginWithDemo(demoUser?: Partial<IUserProfile>, customUsername?: string): Promise<IAuthResult> {
    return await this.request<IAuthResult>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ isDemo: true, demoUser, customUsername }),
    });
  }

  async updateProfile(token: string, updates: { name: string }): Promise<{ success: boolean; user: IUserProfile }> {
    return await this.request<{ success: boolean; user: IUserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
  }

  async getAuthMe(token: string): Promise<{ success: boolean; user: IUserProfile }> {
    return await this.request<{ success: boolean; user: IUserProfile }>('/api/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  async logout(token: string): Promise<{ success: boolean }> {
    try {
      return await this.request<{ success: boolean }>('/api/auth/logout', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (_) {
      return { success: true };
    }
  }

  getStoredAuthToken(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem('gateforge_auth_token');
    } catch (_) {
      return null;
    }
  }

  getStoredUser(): IUserProfile | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('gateforge_auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  setStoredAuth(token: string, user: IUserProfile): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('gateforge_auth_token', token);
      localStorage.setItem('gateforge_auth_user', JSON.stringify(user));
    } catch (_) {}
  }

  clearStoredAuth(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem('gateforge_auth_token');
      localStorage.removeItem('gateforge_auth_user');
    } catch (_) {}
  }
}

export interface IUserProfile {
  id: string;
  googleId: string;
  email: string;
  name: string;
  picture?: string;
  isDemo?: boolean;
  needsUsername?: boolean;
  createdAt?: string;
  lastLoginAt?: string;
  stats?: {
    sessionsCompleted: number;
    questionsAttempted: number;
    correctAnswers: number;
  };
}

export interface IAuthResult {
  success: boolean;
  user: IUserProfile;
  token: string;
  isDemo?: boolean;
  isNewUser?: boolean;
  needsUsername?: boolean;
  error?: string;
}

export interface IAuthConfig {
  googleClientId: string;
  configured: boolean;
}

export interface IRetrievedQuestionRef {
  id: string;
  question: string;
  subject?: string;
  topic?: string;
  year?: number | string;
  question_type?: string;
  similarity_score: number;
  correct_answer?: any;
  explanation?: string;
}

export interface IAskResponse {
  query: string;
  answer: string;
  is_grounded: boolean;
  retrieved_references: IRetrievedQuestionRef[];
  latency_ms: number;
  model_used: string;
}

export interface ITutorHealth {
  status: string;
  questions_indexed: number;
  chroma_status: string;
  mongodb_connected: boolean;
  llm_configured: boolean;
}

export const api = new ApiService();
