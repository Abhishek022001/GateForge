export interface IUserStats {
  sessionsCompleted: number;
  questionsAttempted: number;
  correctAnswers: number;
}

export interface IUserProfile {
  id: string;
  googleId: string;
  email: string;
  name: string;
  picture: string;
  needsUsername: boolean;
  createdAt: string;
  lastLoginAt: string;
  stats: IUserStats;
}

export interface IAuthResult {
  success: boolean;
  user: IUserProfile;
  token: string;
  isDemo?: boolean;
  isNewUser?: boolean;
  needsUsername?: boolean;
}

export declare class AuthService {
  getConfig(): { googleClientId: string; configured: boolean };
  isDemoLoginAllowed(): boolean;
  verifyGoogleCredential(credential: string): Promise<{
    googleId: string;
    email: string;
    name: string;
    picture: string;
    emailVerified: boolean;
  }>;
  upsertUser(
    profile: {
      googleId: string;
      email: string;
      name: string;
      picture?: string;
    },
    options?: { hasCustomUsername?: boolean }
  ): Promise<{ user: IUserProfile; isNewUser: boolean }>;
  createSession(user: IUserProfile, options?: { isDemo?: boolean; ttlMs?: number }): string;
  createSessionAsync(user: IUserProfile, options?: { isDemo?: boolean; ttlMs?: number }): Promise<string>;
  loginWithGoogle(credential: string, customUsername?: string): Promise<IAuthResult>;
  loginWithDemo(demoData?: { customUsername?: string; name?: string }): Promise<IAuthResult>;
  updateUserProfile(userId: string, updates: { name: string }): Promise<IUserProfile>;
  getUserByToken(token: string): Promise<IUserProfile | null>;
  logout(token: string): Promise<boolean>;
  incrementUserStats(userId: string, statKey: keyof IUserStats, incrementBy?: number): Promise<void>;
}

export declare const authService: AuthService;
