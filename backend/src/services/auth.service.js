import crypto from 'node:crypto';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

let UserModel = null;
let AuthSessionModel = null;

const SESSION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000; // 30-day session
const DEMO_SESSION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24-hour ephemeral demo session
const MAX_LOCAL_CACHE_ENTRIES = 5000;
const GOOGLE_TOKENINFO_TIMEOUT_MS = 10000;

function isProductionEnv() {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

function isMongoRequired() {
  return Boolean(process.env.MONGODB_URI) && !(process.env.NODE_ENV === 'test' && !process.env.TEST_WITH_MONGO);
}

function createAuthError(message, statusCode = 401, code = 'AUTH_FAILED') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.status = statusCode;
  err.code = code;
  return err;
}

function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sanitizeUsername(raw, { required = true } = {}) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw createAuthError('Username must be between 2 and 50 characters.', 400, 'INVALID_USERNAME');
    }
    return '';
  }
  if (typeof raw !== 'string') {
    throw createAuthError('Username must be a string.', 400, 'INVALID_USERNAME');
  }
  // Convert whitespace control chars to spaces, strip remaining control characters, and collapse whitespace
  const cleaned = raw.replace(/[\t\n\r]+/g, ' ').replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    if (required) {
      throw createAuthError('Username must be between 2 and 50 characters.', 400, 'INVALID_USERNAME');
    }
    return '';
  }
  if (cleaned.length < 2 || cleaned.length > 50) {
    throw createAuthError('Username must be between 2 and 50 characters.', 400, 'INVALID_USERNAME');
  }
  return cleaned;
}

function getMongoUserModel() {
  if (mongoose.connection?.readyState !== 1) return null;
  if (UserModel) return UserModel;
  try {
    const userSchema = new mongoose.Schema({
      googleId: { type: String, required: true, unique: true, index: true },
      email: { type: String, required: true, index: true },
      name: { type: String, required: true },
      picture: { type: String, default: '' },
      needsUsername: { type: Boolean, default: false },
      createdAt: { type: Date, default: Date.now },
      lastLoginAt: { type: Date, default: Date.now },
      stats: {
        sessionsCompleted: { type: Number, default: 0 },
        questionsAttempted: { type: Number, default: 0 },
        correctAnswers: { type: Number, default: 0 },
      },
    });
    UserModel = mongoose.models.User || mongoose.model('User', userSchema);
    return UserModel;
  } catch (_) {
    return null;
  }
}

function getMongoAuthSessionModel() {
  if (mongoose.connection?.readyState !== 1) return null;
  if (AuthSessionModel) return AuthSessionModel;
  try {
    const sessionSchema = new mongoose.Schema({
      tokenHash: { type: String, required: true, unique: true, index: true },
      userId: { type: String, required: true },
      googleId: { type: String, required: true, index: true },
      isDemo: { type: Boolean, default: false },
      user: { type: mongoose.Schema.Types.Mixed, required: true },
      expiresAt: { type: Date, required: true, index: { expires: 0 } },
    });
    AuthSessionModel = mongoose.models.AuthSession || mongoose.model('AuthSession', sessionSchema);
    return AuthSessionModel;
  } catch (_) {
    return null;
  }
}

// In-Memory Fallback Store (offline MongoDB / unit tests only — NEVER authoritative when MongoDB is connected)
const inMemoryUsers = new Map();
const sessionStore = new Map(); // tokenHash -> { userId, googleId, isDemo, user, expiresAt }

function pruneLocalSessions() {
  const now = Date.now();
  for (const [k, v] of sessionStore.entries()) {
    if (now > v.expiresAt) {
      sessionStore.delete(k);
    }
  }
  if (sessionStore.size > MAX_LOCAL_CACHE_ENTRIES) {
    const excess = sessionStore.size - MAX_LOCAL_CACHE_ENTRIES;
    let removed = 0;
    for (const k of sessionStore.keys()) {
      sessionStore.delete(k);
      removed++;
      if (removed >= excess) break;
    }
  }
}

class AuthService {
  getConfig() {
    const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    return {
      googleClientId,
      configured: Boolean(googleClientId && googleClientId.length > 5),
    };
  }

  isDemoLoginAllowed() {
    if (!isProductionEnv()) return true;
    return process.env.ALLOW_DEMO_LOGIN === 'true';
  }

  /**
   * Verifies Google ID token via Google's official tokeninfo endpoint.
   * Fails closed if GOOGLE_CLIENT_ID is missing in production, enforces email_verified,
   * validates HTTP status code, and enforces a strict 10s request timeout.
   */
  async verifyGoogleCredential(credential) {
    if (!credential || typeof credential !== 'string') {
      throw createAuthError('Missing or invalid Google credential token.', 401, 'AUTH_FAILED');
    }

    const expectedAud = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (isProductionEnv() && !expectedAud) {
      throw createAuthError(
        'Google authentication is not configured on this server (missing GOOGLE_CLIENT_ID).',
        503,
        'AUTH_NOT_CONFIGURED'
      );
    }

    return new Promise((resolve, reject) => {
      const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
      const req = https.get(url, { timeout: GOOGLE_TOKENINFO_TIMEOUT_MS }, (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
          if (rawData.length > 64 * 1024) {
            req.destroy();
            reject(createAuthError('Google verification response exceeded size limit.', 503, 'AUTH_UPSTREAM_UNAVAILABLE'));
          }
        });
        res.on('end', () => {
          const status = res.statusCode || 0;
          if (status >= 500) {
            return reject(createAuthError('Google authentication service is temporarily unavailable.', 503, 'AUTH_UPSTREAM_UNAVAILABLE'));
          }

          let data;
          try {
            data = JSON.parse(rawData);
          } catch (parseErr) {
            return reject(
              createAuthError(
                `Failed to parse Google token verification response: ${parseErr.message}`,
                status >= 400 && status < 500 ? 401 : 503,
                status >= 400 && status < 500 ? 'AUTH_FAILED' : 'AUTH_UPSTREAM_UNAVAILABLE'
              )
            );
          }

          if (status !== 200 || data.error || data.error_description) {
            return reject(createAuthError(data.error_description || data.error || 'Invalid Google token', 401, 'AUTH_FAILED'));
          }

          if (!data.sub || !data.email) {
            return reject(createAuthError('Google token payload missing essential claims (sub, email).', 401, 'AUTH_FAILED'));
          }

          const emailVerified = data.email_verified === 'true' || data.email_verified === true;
          if (!emailVerified) {
            return reject(createAuthError('Google account email is not verified.', 401, 'EMAIL_NOT_VERIFIED'));
          }

          if (expectedAud && data.aud !== expectedAud) {
            return reject(createAuthError('Google token audience does not match configured GOOGLE_CLIENT_ID.', 401, 'AUTH_FAILED'));
          }

          resolve({
            googleId: data.sub,
            email: data.email,
            name: (typeof data.name === 'string' && data.name.trim()) ? data.name.trim().slice(0, 50) : data.email.split('@')[0].slice(0, 50),
            picture: typeof data.picture === 'string' ? data.picture : '',
            emailVerified: true,
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(createAuthError('Google token verification timed out.', 503, 'AUTH_UPSTREAM_TIMEOUT'));
      });

      req.on('error', (netErr) => {
        reject(createAuthError(`Network error during Google token verification: ${netErr.message}`, 503, 'AUTH_UPSTREAM_UNAVAILABLE'));
      });
    });
  }

  /**
   * Atomically upserts a real user in MongoDB (or in-memory fallback when offline/testing).
   * Preserves existing users' custom usernames unless hasCustomUsername === true.
   * Returns { user, isNewUser }.
   */
  async upsertUser(profile, { hasCustomUsername = false } = {}) {
    const Model = getMongoUserModel();
    const now = new Date();

    if (Model) {
      try {
        const setFields = {
          email: profile.email,
          picture: profile.picture || '',
          lastLoginAt: now,
        };
        const setOnInsertFields = {
          googleId: profile.googleId,
          createdAt: now,
          stats: {
            sessionsCompleted: 0,
            questionsAttempted: 0,
            correctAnswers: 0,
          },
        };

        if (hasCustomUsername) {
          setFields.name = profile.name;
          setFields.needsUsername = false;
        } else {
          setOnInsertFields.name = profile.name;
          setOnInsertFields.needsUsername = true;
        }

        const result = await Model.findOneAndUpdate(
          { googleId: profile.googleId },
          {
            $set: setFields,
            $setOnInsert: setOnInsertFields,
          },
          { upsert: true, new: true, includeResultMetadata: true }
        );
        const userDoc = result && typeof result === 'object' && 'value' in result ? result.value : result;
        const isNewUser = result?.lastErrorObject?.updatedExisting !== undefined
          ? !result.lastErrorObject.updatedExisting
          : Boolean(result?.lastErrorObject?.upserted);
        return { user: this.formatUser(userDoc), isNewUser };
      } catch (dbErr) {
        if (isMongoRequired()) {
          throw createAuthError('Authentication database is temporarily unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
        }
        console.warn('[Auth] MongoDB user upsert failed, falling back to in-memory store:', dbErr.message);
      }
    } else if (isMongoRequired()) {
      throw createAuthError('Authentication database is temporarily unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
    }

    // In-Memory Fallback (offline / test mode only)
    let existing = inMemoryUsers.get(profile.googleId);
    const isNewUser = !existing;
    if (existing) {
      existing.email = profile.email;
      existing.lastLoginAt = now.toISOString();
      if (profile.picture !== undefined) existing.picture = profile.picture;
      if (hasCustomUsername) {
        existing.name = profile.name;
        existing.needsUsername = false;
      }
    } else {
      existing = {
        id: 'usr_' + crypto.randomBytes(8).toString('hex'),
        googleId: profile.googleId,
        email: profile.email,
        name: profile.name,
        picture: profile.picture || '',
        needsUsername: !hasCustomUsername,
        createdAt: now.toISOString(),
        lastLoginAt: now.toISOString(),
        stats: {
          sessionsCompleted: 0,
          questionsAttempted: 0,
          correctAnswers: 0,
        },
      };
      inMemoryUsers.set(profile.googleId, existing);
    }
    return { user: this.formatUser(existing), isNewUser };
  }

  formatUser(doc) {
    return {
      id: doc._id ? doc._id.toString() : doc.id,
      googleId: doc.googleId,
      email: doc.email,
      name: doc.name,
      picture: doc.picture || '',
      needsUsername: Boolean(doc.needsUsername),
      createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : (doc.createdAt || new Date().toISOString()),
      lastLoginAt: doc.lastLoginAt instanceof Date ? doc.lastLoginAt.toISOString() : (doc.lastLoginAt || new Date().toISOString()),
      stats: doc.stats || {
        sessionsCompleted: 0,
        questionsAttempted: 0,
        correctAnswers: 0,
      },
    };
  }

  createSession(user, { isDemo = false, ttlMs = SESSION_EXPIRY_MS } = {}) {
    pruneLocalSessions();
    const token = 'gf_auth_' + crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    const expiresAt = Date.now() + ttlMs;
    sessionStore.set(tokenHash, {
      userId: user.id || user.googleId,
      googleId: user.googleId,
      isDemo,
      user: { ...user },
      expiresAt,
    });
    return token;
  }

  async createSessionAsync(user, { isDemo = false, ttlMs = SESSION_EXPIRY_MS } = {}) {
    const token = 'gf_auth_' + crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    const expiresAtMs = Date.now() + ttlMs;
    const SessionModel = getMongoAuthSessionModel();

    if (SessionModel) {
      try {
        await SessionModel.create({
          tokenHash,
          userId: user.id || user.googleId,
          googleId: user.googleId,
          isDemo,
          user: { ...user },
          expiresAt: new Date(expiresAtMs),
        });
        return token;
      } catch (err) {
        if (isMongoRequired()) {
          throw createAuthError('Session store is temporarily unavailable.', 503, 'SESSION_STORE_UNAVAILABLE');
        }
        console.warn('[Auth] Failed to persist session to MongoDB:', err.message);
      }
    } else if (isMongoRequired()) {
      throw createAuthError('Session store is temporarily unavailable.', 503, 'SESSION_STORE_UNAVAILABLE');
    }

    // Offline / test fallback only
    pruneLocalSessions();
    sessionStore.set(tokenHash, {
      userId: user.id || user.googleId,
      googleId: user.googleId,
      isDemo,
      user: { ...user },
      expiresAt: expiresAtMs,
    });
    return token;
  }

  async loginWithGoogle(credential, customUsername = '') {
    const cleanedUsername = sanitizeUsername(customUsername, { required: false });
    const profile = await this.verifyGoogleCredential(credential);
    const hasCustomUsername = Boolean(cleanedUsername);
    if (hasCustomUsername) {
      profile.name = cleanedUsername;
    }
    const { user, isNewUser } = await this.upsertUser(profile, { hasCustomUsername });
    const token = await this.createSessionAsync(user, { isDemo: false, ttlMs: SESSION_EXPIRY_MS });
    return {
      success: true,
      user,
      token,
      isNewUser,
      needsUsername: Boolean(user.needsUsername),
    };
  }

  async loginWithDemo(demoData = {}) {
    if (!this.isDemoLoginAllowed()) {
      throw createAuthError('Demo login is disabled in production.', 403, 'DEMO_LOGIN_DISABLED');
    }

    const rawName = demoData?.customUsername !== undefined
      ? demoData.customUsername
      : demoData?.name;
    const cleanedName = sanitizeUsername(rawName, { required: false }) || 'GATE CS Aspirant';

    // Always generate an isolated ephemeral per-session identity.
    // Never reuse a shared account and never accept arbitrary email or picture from request body.
    const shortId = crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    const demoUser = {
      id: `demo_${shortId}`,
      googleId: `demo-${crypto.randomUUID()}`,
      email: `demo-${shortId}@demo.gateforge.local`,
      name: cleanedName,
      picture: '',
      needsUsername: false,
      createdAt: now,
      lastLoginAt: now,
      stats: {
        sessionsCompleted: 0,
        questionsAttempted: 0,
        correctAnswers: 0,
      },
    };

    if (!getMongoAuthSessionModel()) {
      if (isMongoRequired()) {
        throw createAuthError('Session store is temporarily unavailable.', 503, 'SESSION_STORE_UNAVAILABLE');
      }
      inMemoryUsers.set(demoUser.googleId, demoUser);
    }

    const token = await this.createSessionAsync(demoUser, { isDemo: true, ttlMs: DEMO_SESSION_EXPIRY_MS });
    return {
      success: true,
      user: demoUser,
      token,
      isDemo: true,
    };
  }

  async updateUserProfile(userId, updates = {}) {
    if (!userId || typeof userId !== 'string') {
      throw createAuthError('User ID is required.', 400, 'INVALID_USER_ID');
    }
    const newName = sanitizeUsername(updates.name, { required: true });

    const isDemoUser = userId.startsWith('demo_') || userId.startsWith('demo-');
    const SessionModel = getMongoAuthSessionModel();
    const Model = getMongoUserModel();

    if (SessionModel && isDemoUser) {
      try {
        const doc = await SessionModel.findOneAndUpdate(
          { $or: [{ userId }, { googleId: userId }], isDemo: true },
          { $set: { 'user.name': newName, 'user.needsUsername': false } },
          { new: true }
        ).lean();
        if (!doc) {
          throw createAuthError('Session user not found.', 404, 'USER_NOT_FOUND');
        }
        return doc.user;
      } catch (err) {
        if (err.statusCode) throw err;
        throw createAuthError('Failed to update demo profile.', 503, 'AUTH_STORE_UNAVAILABLE');
      }
    }

    if (Model) {
      try {
        const query = mongoose.isValidObjectId(userId)
          ? { $or: [{ _id: userId }, { googleId: userId }] }
          : { googleId: userId };
        const doc = await Model.findOneAndUpdate(
          query,
          { $set: { name: newName, needsUsername: false } },
          { new: true }
        );
        if (!doc) {
          throw createAuthError('User not found.', 404, 'USER_NOT_FOUND');
        }
        const formatted = this.formatUser(doc);
        if (SessionModel) {
          await SessionModel.updateMany(
            { $or: [{ userId: formatted.id }, { googleId: formatted.googleId }] },
            { $set: { user: formatted } }
          ).catch((err) => {
            console.warn('[Auth] Session snapshot refresh warning:', err?.message || err);
          });
        }
        return formatted;
      } catch (err) {
        if (err.statusCode) throw err;
        if (isMongoRequired()) {
          throw createAuthError('Profile update failed because the database is unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
        }
        console.warn('[Auth] Mongo profile update failed, falling back to in-memory:', err.message);
      }
    } else if (isMongoRequired()) {
      throw createAuthError('Profile update failed because the database is unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
    }

    // In-memory update (offline / test mode only)
    for (const [gid, u] of inMemoryUsers) {
      if (u.id === userId || u.googleId === userId || gid === userId) {
        u.name = newName;
        u.needsUsername = false;
        const formatted = this.formatUser(u);
        for (const [, session] of sessionStore) {
          if (session.userId === userId || session.googleId === userId || session.userId === u.id) {
            session.user = { ...formatted };
          }
        }
        return formatted;
      }
    }

    throw createAuthError('User not found.', 404, 'USER_NOT_FOUND');
  }

  async getUserByToken(token) {
    if (!token || typeof token !== 'string') return null;
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    if (!cleanToken) return null;

    const tokenHash = hashSessionToken(cleanToken);
    const SessionModel = getMongoAuthSessionModel();

    // When MongoDB is connected, ALWAYS treat MongoDB as authoritative so logout revokes globally across instances.
    if (SessionModel) {
      try {
        const dbSession = await SessionModel.findOne({ tokenHash }).lean();
        if (!dbSession) return null;

        const expMs = new Date(dbSession.expiresAt).getTime();
        if (Date.now() > expMs) {
          await SessionModel.deleteOne({ tokenHash }).catch(() => {});
          return null;
        }

        if (dbSession.isDemo || (dbSession.googleId && dbSession.googleId.startsWith('demo-'))) {
          return dbSession.user;
        }

        const Model = getMongoUserModel();
        if (Model && dbSession.googleId) {
          const doc = await Model.findOne({ googleId: dbSession.googleId }).lean();
          if (doc) {
            return this.formatUser(doc);
          }
        }
        return dbSession.user;
      } catch (err) {
        if (isMongoRequired()) {
          throw createAuthError('Session verification service is temporarily unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
        }
      }
    } else if (isMongoRequired()) {
      throw createAuthError('Session verification service is temporarily unavailable.', 503, 'AUTH_STORE_UNAVAILABLE');
    }

    // Offline / test fallback
    const session = sessionStore.get(tokenHash);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      sessionStore.delete(tokenHash);
      return null;
    }
    return session.user;
  }

  async logout(token) {
    if (!token || typeof token !== 'string') return false;
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    if (!cleanToken) return false;

    const tokenHash = hashSessionToken(cleanToken);
    const deletedLocal = sessionStore.delete(tokenHash);
    const SessionModel = getMongoAuthSessionModel();
    if (SessionModel) {
      try {
        const res = await SessionModel.deleteOne({ tokenHash });
        return deletedLocal || (res?.deletedCount || 0) > 0;
      } catch (err) {
        if (isMongoRequired()) {
          throw createAuthError('Failed to revoke session.', 503, 'AUTH_STORE_UNAVAILABLE');
        }
      }
    }
    return deletedLocal;
  }

  async incrementUserStats(userId, statKey, incrementBy = 1) {
    if (!userId || typeof userId !== 'string') return;
    const allowedStats = new Set(['sessionsCompleted', 'questionsAttempted', 'correctAnswers']);
    if (!allowedStats.has(statKey)) return;

    const Model = getMongoUserModel();
    const isDemoUser = userId.startsWith('demo_') || userId.startsWith('demo-');

    if (Model && !isDemoUser) {
      try {
        const query = mongoose.isValidObjectId(userId)
          ? { $or: [{ _id: userId }, { googleId: userId }] }
          : { googleId: userId };
        await Model.findOneAndUpdate(query, { $inc: { [`stats.${statKey}`]: incrementBy } });
        return;
      } catch (_) {}
    }

    for (const [, u] of inMemoryUsers) {
      if (u.id === userId || u.googleId === userId) {
        if (!u.stats) u.stats = { sessionsCompleted: 0, questionsAttempted: 0, correctAnswers: 0 };
        u.stats[statKey] = (u.stats[statKey] || 0) + incrementBy;
        break;
      }
    }
  }
}

export const authService = new AuthService();
