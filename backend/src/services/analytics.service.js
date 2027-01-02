import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_VERCEL = Boolean(process.env.VERCEL);
const IS_TEST = process.env.NODE_ENV === 'test';
const IS_PROD = process.env.NODE_ENV === 'production' || IS_VERCEL;
const SNAPSHOT_DIR = IS_VERCEL
  ? '/tmp/gateforge-data'
  : path.resolve(__dirname, '../../data');
const SNAPSHOT_FILE = path.join(SNAPSHOT_DIR, 'analytics_snapshot.json');

const SESSION_WINDOW_MS = 30 * 60 * 1000; // 30-minute standard session deduplication
const LIVE_WINDOW_MS = 75 * 1000; // 75-second sliding window for active live users (tolerates 2 missed 25s heartbeats)
const MAX_LIVE_SESSIONS = 5000;
const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const INVALID_SESSION_IDS = new Set([
  'null',
  'undefined',
  'nan',
  'true',
  'false',
  'none',
  'anonymous',
]);
const SERVER_SALT = process.env.ANALYTICS_SALT || 'gateforge_prod_analytics_v1';

const ALWAYS_BOT_UA_PATTERNS = [
  'bot',
  'crawler',
  'spider',
  'slurp',
  'render/',
  'vercel',
  'healthcheck',
  'uptime',
  'pingdom',
  'statuscake',
  'checkly',
  'betteruptime',
  'freshping',
  'datadog',
  'newrelic',
  'curl/',
  'wget/',
  'headless',
  'lighthouse',
  'gtmetrix',
  'pagespeed',
  'whatsapp',
  'telegram',
  'discord',
  'playwright',
  'puppeteer',
  'python-requests',
  'python-urllib',
  'httpx',
  'axios',
  'go-http-client',
  'java/',
  'okhttp',
  'yandex',
  'bingpreview',
  'applebot',
  'facebookexternalhit',
  'twitterbot',
  'slackbot',
  'linkedinbot',
  'semrush',
  'ahrefs',
  'bytespider',
  'petalbot',
  'gptbot',
  'claudebot',
  'anthropic',
  'perplexity',
  'postman',
  'insomnia',
  'synthetic',
  'preview',
];

function sanitizeSessionId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !SESSION_ID_REGEX.test(trimmed)) return null;
  if (INVALID_SESSION_IDS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

if (IS_PROD && !process.env.ANALYTICS_SALT) {
  console.warn('[Analytics] ANALYTICS_SALT is not configured in production; using fallback salt.');
}

// Mongoose Models Cache
let MetricModel = null;
let VisitorModel = null;
let LiveSessionModel = null;

function getMongoModels() {
  if (mongoose.connection?.readyState !== 1) {
    return { MetricModel: null, VisitorModel: null, LiveSessionModel: null };
  }
  try {
    if (!MetricModel) {
      const metricSchema = new mongoose.Schema({
        _id: { type: String, default: 'global_metrics' },
        totalVisits: { type: Number, default: 0 },
        uniqueVisitors: { type: Number, default: 0 },
        updatedAt: { type: Date, default: Date.now },
      });
      MetricModel = mongoose.models.GlobalMetric || mongoose.model('GlobalMetric', metricSchema);
    }
    if (!VisitorModel) {
      const visitorSchema = new mongoose.Schema({
        hash: { type: String, required: true, unique: true, index: true },
        firstSeen: { type: Date, default: Date.now },
        lastSeen: { type: Date, default: Date.now, index: true },
      });
      VisitorModel = mongoose.models.VisitorHash || mongoose.model('VisitorHash', visitorSchema);
    }
    if (!LiveSessionModel) {
      const liveSchema = new mongoose.Schema({
        key: { type: String, required: true, unique: true, index: true },
        expiresAt: { type: Date, required: true, index: { expires: 0 } },
      });
      LiveSessionModel = mongoose.models.LiveSession || mongoose.model('LiveSession', liveSchema);
    }
    return { MetricModel, VisitorModel, LiveSessionModel };
  } catch (_) {
    return { MetricModel: null, VisitorModel: null, LiveSessionModel: null };
  }
}

class AnalyticsService {
  constructor() {
    this.totalVisits = 0;
    this.uniqueVisitorsCount = 0;
    this.inMemoryVisitorCache = new Map(); // Map<hash, lastSeenTimestamp>
    this.liveSessions = new Map(); // Map<sessionKey, lastSeenTimestamp>
    this.saveTimeout = null;
    this._syncPromise = null;
    this._syncedFromDb = false;

    if (!IS_TEST && !IS_VERCEL && !process.env.MONGODB_URI) {
      this.loadSnapshot();
    }
    this.setupMongoSync();
    if (!IS_VERCEL) {
      this.setupLivePruning();
    }
  }

  async ensureSynced() {
    if (this._syncedFromDb) return;
    if (this._syncPromise) return this._syncPromise;
    if (mongoose.connection?.readyState === 1) {
      return this.syncFromDb();
    }
  }

  setupLivePruning() {
    try {
      const pruningInterval = setInterval(() => {
        this.getLiveCount();
      }, 30000);
      if (pruningInterval && typeof pruningInterval.unref === 'function') {
        pruningInterval.unref();
      }
    } catch (_) {}
  }

  loadSnapshot() {
    try {
      if (fs.existsSync(SNAPSHOT_FILE)) {
        const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
        const data = JSON.parse(raw);
        this.totalVisits = Number(data.totalVisits) || 0;
        this.uniqueVisitorsCount = Number(data.uniqueVisitors) || 0;
        if (Array.isArray(data.recentHashes)) {
          for (const item of data.recentHashes) {
            if (item && item.h && item.t) {
              this.inMemoryVisitorCache.set(item.h, item.t);
            }
          }
        }
      }
    } catch (_) {}
  }

  saveSnapshot() {
    if (IS_TEST || IS_VERCEL || process.env.MONGODB_URI) return;
    try {
      if (!fs.existsSync(SNAPSHOT_DIR)) {
        fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
      }
      const recentHashes = Array.from(this.inMemoryVisitorCache.entries())
        .slice(-2000)
        .map(([h, t]) => ({ h, t }));
      const payload = {
        totalVisits: this.totalVisits,
        uniqueVisitors: this.uniqueVisitorsCount,
        recentHashes,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(payload, null, 2), 'utf8');
    } catch (_) {}
  }

  scheduleSnapshot() {
    if (IS_TEST || IS_VERCEL || process.env.MONGODB_URI) return;
    if (this.saveTimeout) return;
    this.saveTimeout = setTimeout(() => {
      this.saveTimeout = null;
      this.saveSnapshot();
    }, 5000);
    if (this.saveTimeout && typeof this.saveTimeout.unref === 'function') {
      this.saveTimeout.unref();
    }
  }

  setupMongoSync() {
    try {
      if (mongoose.connection) {
        if (mongoose.connection.readyState === 1) {
          this.syncFromDb();
        }
        mongoose.connection.on('connected', () => {
          this._syncedFromDb = false;
          this.syncFromDb();
        });
      }
    } catch (_) {}
  }

  syncFromDb() {
    if (this._syncPromise) return this._syncPromise;

    this._syncPromise = (async () => {
      const { MetricModel, VisitorModel } = getMongoModels();
      if (!MetricModel || !VisitorModel) return;

      try {
        const doc = await MetricModel.findById('global_metrics').lean();
        if (doc) {
          this.totalVisits = doc.totalVisits || 0;
          this.uniqueVisitorsCount = doc.uniqueVisitors || 0;
        } else {
          const count = await VisitorModel.countDocuments();
          const upserted = await MetricModel.findOneAndUpdate(
            { _id: 'global_metrics' },
            {
              $setOnInsert: {
                _id: 'global_metrics',
                totalVisits: this.totalVisits,
                uniqueVisitors: Math.max(this.uniqueVisitorsCount, count),
                updatedAt: new Date(),
              },
            },
            { upsert: true, new: true }
          ).lean();
          if (upserted) {
            this.totalVisits = upserted.totalVisits || 0;
            this.uniqueVisitorsCount = upserted.uniqueVisitors || 0;
          }
        }
        console.log(`[Analytics] Synchronized with MongoDB: ${this.uniqueVisitorsCount} unique visitors, ${this.totalVisits} total visits.`);
        this._syncedFromDb = true;
      } catch (err) {
        console.warn('[Analytics] DB sync error:', err.message);
      } finally {
        this._syncPromise = null;
      }
    })();

    return this._syncPromise;
  }

  extractClientInfo(req) {
    if (!req) return { clientIp: '127.0.0.1', userAgent: 'unknown', isBot: false };

    const xForwardedFor = req.headers?.['x-forwarded-for'];
    let clientIp = '';
    if (xForwardedFor) {
      const parts = String(xForwardedFor).split(',');
      if (parts.length > 0 && parts[0].trim()) {
        clientIp = parts[0].trim();
      }
    }
    if (!clientIp) {
      clientIp = req.headers?.['x-real-ip'] || req.socket?.remoteAddress || '127.0.0.1';
    }

    const userAgent = String(req.headers?.['user-agent'] || '').trim();
    const lowerAgent = userAgent.toLowerCase();

    const purpose = String(req.headers?.['purpose'] || '').toLowerCase();
    const secPurpose = String(req.headers?.['sec-purpose'] || '').toLowerCase();
    const isPrefetch =
      purpose.includes('prefetch') ||
      purpose.includes('prerender') ||
      secPurpose.includes('prefetch') ||
      secPurpose.includes('prerender') ||
      Boolean(req.headers?.['x-middleware-prefetch']) ||
      Boolean(req.headers?.['x-vercel-cron']);

    const matchesKnownBot = ALWAYS_BOT_UA_PATTERNS.some((pat) => lowerAgent.includes(pat));
    const matchesProdOnlyBot =
      !IS_TEST &&
      (!userAgent ||
        lowerAgent === 'unknown' ||
        /^node(\b|\/)/.test(lowerAgent) ||
        lowerAgent.includes('undici'));

    const isBot = isPrefetch || matchesKnownBot || matchesProdOnlyBot;

    return { clientIp, userAgent: userAgent || 'unknown', isBot };
  }

  generateHash(clientIp, userAgent) {
    return crypto
      .createHash('sha256')
      .update(`${clientIp}::${userAgent}::${SERVER_SALT}`)
      .digest('hex');
  }

  /**
   * Derives a strictly session-scoped live presence key.
   * Returns null when missing/invalid/bot so read-only peeks (e.g. HomePage or uptime checks)
   * NEVER create phantom ip_<hash> live sessions that double-count real users.
   */
  deriveSessionKey(req, sessionId = null) {
    const { isBot } = this.extractClientInfo(req);
    if (isBot) return null;

    const cleanId = sanitizeSessionId(sessionId);
    if (!cleanId) return null;

    const keyHash = crypto
      .createHash('sha256')
      .update(`${cleanId}::${SERVER_SALT}`)
      .digest('hex')
      .slice(0, 32);
    return `sess_${keyHash}`;
  }

  capLiveSessions() {
    const now = Date.now();
    for (const [key, timestamp] of this.liveSessions.entries()) {
      if (now - timestamp > LIVE_WINDOW_MS) {
        this.liveSessions.delete(key);
      }
    }
    if (this.liveSessions.size >= MAX_LIVE_SESSIONS) {
      const excess = this.liveSessions.size - MAX_LIVE_SESSIONS + 1;
      let removed = 0;
      for (const k of this.liveSessions.keys()) {
        this.liveSessions.delete(k);
        removed++;
        if (removed >= excess) break;
      }
    }
  }

  registerLive(req, sessionId = null) {
    const key = this.deriveSessionKey(req, sessionId);
    if (!key) return null;

    this.capLiveSessions();
    this.liveSessions.delete(key); // refresh LRU position
    this.liveSessions.set(key, Date.now());
    return key;
  }

  async registerLiveAsync(req, sessionId = null) {
    const key = this.registerLive(req, sessionId);
    if (!key) return;
    const { LiveSessionModel } = getMongoModels();
    if (LiveSessionModel) {
      const expiresAt = new Date(Date.now() + LIVE_WINDOW_MS);
      try {
        await LiveSessionModel.updateOne(
          { key },
          { $set: { key, expiresAt } },
          { upsert: true }
        );
      } catch (err) {
        if (err?.code === 11000) {
          // Concurrent upsert race on unique key; retry update without upsert
          await LiveSessionModel.updateOne({ key }, { $set: { expiresAt } }).catch(() => {});
        } else {
          console.warn('[Analytics] LiveSession upsert warning:', err?.message || err);
        }
      }
    }
  }

  recordHeartbeat(req, sessionId = null) {
    this.registerLive(req, sessionId);
    return this.getStats();
  }

  async recordHeartbeatAsync(req, sessionId = null) {
    await this.registerLiveAsync(req, sessionId);
    return this.getStatsAsync();
  }

  recordLeave(req, sessionId = null) {
    const key = this.deriveSessionKey(req, sessionId);
    if (key) {
      this.liveSessions.delete(key);
    }
    return this.getLiveCount();
  }

  async recordLeaveAsync(req, sessionId = null) {
    const key = this.deriveSessionKey(req, sessionId);
    if (!key) {
      return this.getLiveCountAsync();
    }

    this.liveSessions.delete(key);

    const { LiveSessionModel } = getMongoModels();
    if (LiveSessionModel) {
      try {
        await LiveSessionModel.deleteOne({ key });
      } catch (err) {
        console.warn('[Analytics] LiveSession delete warning:', err?.message || err);
      }
    }
    return this.getLiveCountAsync();
  }

  getLiveCount() {
    const now = Date.now();
    for (const [key, timestamp] of this.liveSessions.entries()) {
      if (now - timestamp > LIVE_WINDOW_MS) {
        this.liveSessions.delete(key);
      }
    }
    return this.liveSessions.size;
  }

  async getLiveCountAsync() {
    const { LiveSessionModel } = getMongoModels();
    if (LiveSessionModel) {
      try {
        return await LiveSessionModel.countDocuments({ expiresAt: { $gt: new Date() } });
      } catch (err) {
        console.warn('[Analytics] LiveSession count warning:', err?.message || err);
      }
    }
    return this.getLiveCount();
  }

  async recordVisit(req, sessionId = null) {
    const { clientIp, userAgent, isBot } = this.extractClientInfo(req);
    if (isBot) {
      return this.getStatsAsync();
    }

    const cleanSessionId = sanitizeSessionId(sessionId);
    if (cleanSessionId) {
      await this.registerLiveAsync(req, cleanSessionId);
    }

    const hash = this.generateHash(clientIp, userAgent);
    const now = Date.now();
    const nowDate = new Date(now);
    const sessionCutoff = new Date(now - SESSION_WINDOW_MS);

    const { MetricModel, VisitorModel } = getMongoModels();
    if (MetricModel && VisitorModel) {
      try {
        // Atomic upsert eliminates TOCTOU duplicate-key races and cold-start double-counting.
        const result = await VisitorModel.findOneAndUpdate(
          { hash },
          {
            $setOnInsert: {
              hash,
              firstSeen: nowDate,
              lastSeen: nowDate,
            },
          },
          { upsert: true, new: false, includeResultMetadata: true }
        );

        const isNewVisitor = !result?.lastErrorObject?.updatedExisting;
        let updatedMetric = null;

        if (isNewVisitor) {
          updatedMetric = await MetricModel.findByIdAndUpdate(
            'global_metrics',
            {
              $inc: { uniqueVisitors: 1, totalVisits: 1 },
              $set: { updatedAt: nowDate },
            },
            { upsert: true, new: true }
          ).lean();
        } else {
          // Only increment totalVisits if the previous lastSeen is strictly older than SESSION_WINDOW_MS.
          const updateRes = await VisitorModel.updateOne(
            { hash, lastSeen: { $lt: sessionCutoff } },
            { $set: { lastSeen: nowDate } }
          );
          if (updateRes?.modifiedCount === 1) {
            updatedMetric = await MetricModel.findByIdAndUpdate(
              'global_metrics',
              {
                $inc: { totalVisits: 1 },
                $set: { updatedAt: nowDate },
              },
              { upsert: true, new: true }
            ).lean();
          } else {
            updatedMetric = await MetricModel.findById('global_metrics').lean();
          }
        }

        if (updatedMetric) {
          this.uniqueVisitorsCount = updatedMetric.uniqueVisitors || 0;
          this.totalVisits = updatedMetric.totalVisits || 0;
        }
        this.inMemoryVisitorCache.set(hash, now);
        return this.getStatsAsync();
      } catch (err) {
        console.warn('[Analytics] Mongo visit recording warning:', err?.message || err);
      }
    }

    // In-Memory Fallback (offline / test mode only)
    const lastSeen = this.inMemoryVisitorCache.get(hash);
    const isNewVisitor = !lastSeen;
    const isNewSession = !lastSeen || (now - lastSeen > SESSION_WINDOW_MS);

    this.inMemoryVisitorCache.set(hash, now);
    if (this.inMemoryVisitorCache.size > 50000) {
      const oldestEntries = Array.from(this.inMemoryVisitorCache.entries()).slice(0, 5000);
      for (const [k] of oldestEntries) {
        this.inMemoryVisitorCache.delete(k);
      }
    }

    if (isNewVisitor) this.uniqueVisitorsCount++;
    if (isNewSession) this.totalVisits++;

    this.scheduleSnapshot();
    return this.getStats();
  }

  getStats() {
    const live = this.getLiveCount();
    return {
      uniqueVisitors: this.uniqueVisitorsCount,
      peopleVisitedSoFar: this.uniqueVisitorsCount,
      totalVisits: this.totalVisits,
      liveUsers: Math.max(0, live),
    };
  }

  async getStatsAsync() {
    const live = await this.getLiveCountAsync();
    return {
      uniqueVisitors: this.uniqueVisitorsCount,
      peopleVisitedSoFar: this.uniqueVisitorsCount,
      totalVisits: this.totalVisits,
      liveUsers: Math.max(0, live),
    };
  }
}

export const analyticsService = new AnalyticsService();
