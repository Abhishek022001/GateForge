import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { AIError } from './ai.interface.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SESSIONS_DIR = process.env.VERCEL
  ? '/tmp/gateforge-sessions'
  : path.resolve(__dirname, '../../data/sessions');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidSessionId(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

function isMongoRequired() {
  return Boolean(process.env.MONGODB_URI) && !(process.env.NODE_ENV === 'test' && !process.env.TEST_WITH_MONGO);
}

let PracticeSessionModel = null;

function getMongoPracticeSessionModel() {
  if (mongoose.connection?.readyState !== 1) return null;
  if (PracticeSessionModel) return PracticeSessionModel;
  try {
    const schema = new mongoose.Schema({
      sessionId: { type: String, required: true, unique: true, index: true },
      kind: { type: String, enum: ['single', 'multi'], default: 'multi' },
      data: { type: mongoose.Schema.Types.Mixed, required: true },
      expiresAt: { type: Date, required: true, index: { expires: 0 } },
    });
    PracticeSessionModel =
      mongoose.models.PracticeSession || mongoose.model('PracticeSession', schema);
    return PracticeSessionModel;
  } catch (_) {
    return null;
  }
}

export class PracticeSessionService {
  constructor(ttlMs = 60 * 60 * 1000) {
    // Default TTL: 1 hour (3600000 ms)
    this.sessions = new Map();
    this.multiSessions = new Map();
    this.ttlMs = ttlMs;
  }

  canUseDiskFallback() {
    return !isMongoRequired();
  }

  getSafeSessionFilePath(sessionId) {
    if (!isValidSessionId(sessionId)) return null;
    const baseDir = path.resolve(SESSIONS_DIR);
    const resolved = path.resolve(baseDir, `${sessionId}.json`);
    if (!resolved.startsWith(baseDir + path.sep)) return null;
    return resolved;
  }

  ensureSessionDir() {
    if (!this.canUseDiskFallback()) return;
    try {
      if (!fs.existsSync(SESSIONS_DIR)) {
        fs.mkdirSync(SESSIONS_DIR, { recursive: true });
      }
    } catch (_) {}
  }

  saveSessionToDisk(sessionId, data) {
    if (!this.canUseDiskFallback()) return;
    const file = this.getSafeSessionFilePath(sessionId);
    if (!file) return;
    try {
      this.ensureSessionDir();
      fs.writeFileSync(file, JSON.stringify(data), 'utf8');
    } catch (_) {}
  }

  loadSessionFromDisk(sessionId) {
    if (!this.canUseDiskFallback()) return null;
    const file = this.getSafeSessionFilePath(sessionId);
    if (!file) return null;
    try {
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, 'utf8');
        const data = JSON.parse(raw);
        if (data && data.expiresAt && Date.now() < data.expiresAt) {
          return data;
        }
        fs.unlinkSync(file);
      }
    } catch (_) {}
    return null;
  }

  deleteSessionFromDisk(sessionId) {
    if (!this.canUseDiskFallback()) return;
    const file = this.getSafeSessionFilePath(sessionId);
    if (!file) return;
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (_) {}
  }

  /**
   * Generates an unpredictable UUID session ID, stores the verified candidate server-side,
   * and returns the session ID.
   */
  createSession(question) {
    this.cleanupExpired();

    const id = crypto.randomUUID();
    const now = Date.now();

    this.sessions.set(id, {
      id,
      question: { ...question },
      createdAt: now,
      expiresAt: now + this.ttlMs,
    });

    return id;
  }

  /**
   * Retrieves a session by ID if valid, exists, and has not expired.
   */
  getSession(id) {
    if (!isValidSessionId(id)) return null;
    const entry = this.sessions.get(id);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.sessions.delete(id);
      return null;
    }

    return entry;
  }

  /**
   * Creates a multi-question practice session (Checkpoint 4B).
   */
  createMultiQuestionSession(config, questions, { persistToDisk = true } = {}) {
    this.cleanupExpired();

    const sessionId = crypto.randomUUID();
    const now = Date.now();

    const sessionQuestions = (questions || []).map((q) => {
      const qId = crypto.randomUUID();
      const sanitized = this.getSanitizedQuestion(q, qId);
      return {
        id: qId,
        fullQuestion: { ...q },
        sanitizedQuestion: sanitized,
      };
    });

    const sessionData = {
      sessionId,
      config: { ...config },
      questions: sessionQuestions,
      createdAt: now,
      expiresAt: now + this.ttlMs,
      submitted: false,
      answers: {},
      currentIndex: 0,
    };

    this.multiSessions.set(sessionId, sessionData);
    if (persistToDisk) {
      this.saveSessionToDisk(sessionId, sessionData);
    }

    return {
      sessionId,
      questions: sessionQuestions.map((sq) => sq.sanitizedQuestion),
    };
  }

  /**
   * Retrieves a multi-question session by ID if valid and not expired.
   */
  getMultiQuestionSession(sessionId) {
    if (!isValidSessionId(sessionId)) return null;

    let entry = this.multiSessions.get(sessionId);
    if (!entry) {
      entry = this.loadSessionFromDisk(sessionId);
      if (entry) {
        this.multiSessions.set(sessionId, entry);
      }
    }
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.multiSessions.delete(sessionId);
      this.deleteSessionFromDisk(sessionId);
      return null;
    }

    return entry;
  }

  formatSanitizedSession(session) {
    if (!session) return null;
    return {
      sessionId: session.sessionId,
      config: session.config,
      questions: session.questions.map((q) => q.sanitizedQuestion),
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      submitted: session.submitted,
      answers: session.answers || {},
      currentIndex: typeof session.currentIndex === 'number' ? session.currentIndex : 0,
      submissionResult: session.submissionResult,
    };
  }

  /**
   * Retrieves a sanitized multi-question session safe for client consumption.
   */
  getSanitizedSession(sessionId) {
    const session = this.getMultiQuestionSession(sessionId);
    return this.formatSanitizedSession(session);
  }

  /**
   * Updates live progress in the local cache / disk fallback.
   */
  updateSessionProgress(sessionId, progress = {}) {
    if (!isValidSessionId(sessionId)) return false;
    const session = this.getMultiQuestionSession(sessionId);
    if (!session || session.submitted) {
      return false;
    }

    const validQuestionIds = new Set((session.questions || []).map((q) => q.id));
    if (progress.answers && typeof progress.answers === 'object' && !Array.isArray(progress.answers)) {
      const nextAnswers = { ...(session.answers || {}) };
      for (const [k, v] of Object.entries(progress.answers)) {
        if (validQuestionIds.has(k) && isValidSessionId(k)) {
          nextAnswers[k] = v;
        }
      }
      session.answers = nextAnswers;
    }
    if (typeof progress.currentIndex === 'number' && Number.isInteger(progress.currentIndex) && progress.currentIndex >= 0) {
      const maxIdx = Math.max(0, (session.questions?.length || 1) - 1);
      session.currentIndex = Math.min(progress.currentIndex, maxIdx);
    }

    this.multiSessions.set(sessionId, session);
    this.saveSessionToDisk(sessionId, session);
    return true;
  }

  evaluateMultiQuestionSubmission(session, userAnswers = {}) {
    const safeAnswers = userAnswers && typeof userAnswers === 'object' && !Array.isArray(userAnswers)
      ? userAnswers
      : {};

    const total = session.questions.length;
    let attempted = 0;
    let unanswered = 0;
    let correct = 0;
    let incorrect = 0;

    const results = [];

    for (const qEntry of session.questions) {
      const { id, fullQuestion } = qEntry;
      const ans = safeAnswers[id];

      const isAnswered =
        ans !== undefined &&
        ans !== null &&
        (typeof ans === 'string'
          ? ans.trim() !== ''
          : Array.isArray(ans)
          ? ans.length > 0
          : true);

      const qType = fullQuestion.questionType || 'MCQ';
      const formattedCorrectAnswer =
        fullQuestion.correctAnswer ??
        (fullQuestion.numericalAnswer
          ? `${fullQuestion.numericalAnswer.min} to ${fullQuestion.numericalAnswer.max}`
          : 'N/A');

      if (!isAnswered) {
        unanswered++;
        results.push({
          questionId: id,
          question: fullQuestion.question,
          questionType: qType,
          options: fullQuestion.options,
          userAnswer: null,
          isAttempted: false,
          isCorrect: false,
          correctAnswer: formattedCorrectAnswer,
          explanation: fullQuestion.explanation || 'Detailed step-by-step solution verified.',
          subject: fullQuestion.subject,
          topic: fullQuestion.topic,
          concepts: fullQuestion.concepts || [],
        });
      } else {
        attempted++;
        const evalResult = this.evaluateQuestionAnswer(fullQuestion, ans);
        if (evalResult.isCorrect) {
          correct++;
        } else {
          incorrect++;
        }

        results.push({
          questionId: id,
          question: fullQuestion.question,
          questionType: qType,
          options: fullQuestion.options,
          userAnswer: ans,
          isAttempted: true,
          isCorrect: evalResult.isCorrect,
          correctAnswer: evalResult.correctAnswer,
          explanation: evalResult.explanation,
          subject: fullQuestion.subject,
          topic: fullQuestion.topic,
          concepts: fullQuestion.concepts || [],
        });
      }
    }

    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;

    return {
      total,
      attempted,
      unanswered,
      correct,
      incorrect,
      percentage,
      results,
    };
  }

  /**
   * Submits and evaluates a multi-question practice session (sync local mode).
   */
  submitMultiQuestionSession(sessionId, userAnswers = {}) {
    if (!isValidSessionId(sessionId)) {
      throw new AIError('Invalid practice session ID.', 'INVALID_SESSION_ID', 400);
    }

    const session = this.getMultiQuestionSession(sessionId);
    if (!session) {
      throw new AIError(
        'Practice session not found or has expired. Please generate a new practice set.',
        'SESSION_NOT_FOUND',
        404
      );
    }

    if (session.submitted && session.submissionResult) {
      return session.submissionResult;
    }

    const submissionResult = this.evaluateMultiQuestionSubmission(session, userAnswers);
    const safeAnswers = userAnswers && typeof userAnswers === 'object' && !Array.isArray(userAnswers)
      ? userAnswers
      : {};
    session.answers = { ...(session.answers || {}), ...safeAnswers };
    session.submitted = true;
    session.submissionResult = submissionResult;
    this.saveSessionToDisk(sessionId, session);

    return submissionResult;
  }

  /**
   * Returns a sanitized question object with correctAnswer, numericalAnswer,
   * and explanation stripped to prevent answer leakage in the browser.
   */
  getSanitizedQuestion(question, sessionQuestionId) {
    const safeSource = question.source && typeof question.source === 'object'
      ? {
          type: question.source.type,
          ...(question.source.provider ? { provider: question.source.provider } : {}),
          ...(question.source.exam ? { exam: question.source.exam } : {}),
          ...(question.source.year ? { year: question.source.year } : {}),
          ...(question.source.notes ? { notes: question.source.notes } : {}),
        }
      : { type: 'AI_GENERATED' };

    return {
      id: sessionQuestionId,
      question: question.question,
      questionType: question.questionType,
      options: question.options || [],
      subject: question.subject,
      topic: question.topic,
      subtopic: question.subtopic,
      difficulty: question.difficulty,
      concepts: question.concepts || [],
      reasoningType: question.reasoningType || [],
      source: safeSource,
      ...(question.imageUrl ? { imageUrl: question.imageUrl } : {}),
      ...(question.isCuratedFallback ? { isCuratedFallback: true } : {}),
    };
  }

  /**
   * Shared evaluation logic for MCQ, MSQ, and NAT questions.
   */
  evaluateQuestionAnswer(question, userAnswer) {
    const qType = question.questionType || 'MCQ';
    let isCorrect = false;
    const tol = typeof question.numericalTolerance === 'number'
      ? question.numericalTolerance
      : typeof question.tolerance === 'number'
      ? question.tolerance
      : 0.01;

    if (qType === 'MCQ') {
      const normalizedUser = String(userAnswer).trim().toUpperCase();
      const normalizedCorrect = String(question.correctAnswer).trim().toUpperCase();

      isCorrect =
        normalizedUser === normalizedCorrect ||
        (question.options || []).some(
          (opt) =>
            opt.id.toUpperCase() === normalizedCorrect &&
            opt.text.trim().toLowerCase() === String(userAnswer).trim().toLowerCase()
        );
    } else if (qType === 'MSQ') {
      let userList = [];
      if (Array.isArray(userAnswer)) {
        userList = userAnswer.map((a) => String(a).trim().toUpperCase());
      } else if (typeof userAnswer === 'string') {
        userList = userAnswer.split(',').map((a) => a.trim().toUpperCase());
      }

      let correctList = [];
      if (Array.isArray(question.correctAnswer)) {
        correctList = question.correctAnswer.map((a) => String(a).trim().toUpperCase());
      } else if (typeof question.correctAnswer === 'string') {
        correctList = question.correctAnswer.split(',').map((a) => a.trim().toUpperCase());
      }

      const uniqueUser = Array.from(new Set(userList)).filter(Boolean).sort();
      const uniqueCorrect = Array.from(new Set(correctList)).filter(Boolean).sort();

      isCorrect =
        uniqueUser.length === uniqueCorrect.length &&
        uniqueUser.every((val, idx) => val === uniqueCorrect[idx]);
    } else if (qType === 'NAT') {
      const userNum = parseFloat(String(userAnswer).trim());
      const range =
        question.numericalAnswer && typeof question.numericalAnswer.min === 'number'
          ? question.numericalAnswer
          : question.numericalRange && typeof question.numericalRange.min === 'number'
          ? question.numericalRange
          : null;

      if (!isNaN(userNum) && range) {
        isCorrect = userNum >= range.min - 1e-9 && userNum <= range.max + 1e-9;
      } else {
        const correctNum = parseFloat(String(question.correctAnswer).trim());
        if (!isNaN(userNum) && !isNaN(correctNum)) {
          isCorrect = Math.abs(userNum - correctNum) <= tol + 1e-9;
        } else {
          isCorrect = false;
        }
      }
    }

    return {
      isCorrect,
      correctAnswer:
        question.correctAnswer ??
        (question.numericalAnswer
          ? `${question.numericalAnswer.min} to ${question.numericalAnswer.max}`
          : 'N/A'),
      explanation: question.explanation || 'Detailed step-by-step solution verified.',
      tolerance: tol,
    };
  }

  /**
   * Evaluates user answer against the stored single-question session.
   */
  evaluateAnswerFromEntry(sessionQuestionId, entry, userAnswer) {
    if (!entry) {
      throw new AIError(
        'Practice session question not found or has expired. Please generate a new question.',
        'SESSION_NOT_FOUND',
        404
      );
    }

    if (
      userAnswer === undefined ||
      userAnswer === null ||
      (typeof userAnswer === 'string' && userAnswer.trim() === '')
    ) {
      throw new AIError('Missing required "answer" field.', 'MISSING_ANSWER', 400);
    }

    const evalResult = this.evaluateQuestionAnswer(entry.question, userAnswer);

    return {
      questionId: sessionQuestionId,
      questionType: entry.question.questionType || 'MCQ',
      isCorrect: evalResult.isCorrect,
      userAnswer,
      correctAnswer: evalResult.correctAnswer,
      explanation: evalResult.explanation,
      tolerance: evalResult.tolerance,
    };
  }

  evaluateAnswer(sessionQuestionId, userAnswer) {
    if (!isValidSessionId(sessionQuestionId)) {
      throw new AIError('Invalid practice session question ID.', 'INVALID_SESSION_ID', 400);
    }
    return this.evaluateAnswerFromEntry(sessionQuestionId, this.getSession(sessionQuestionId), userAnswer);
  }

  async saveSessionToDb(sessionId, kind, data) {
    const Model = getMongoPracticeSessionModel();
    if (!Model) {
      if (isMongoRequired()) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      return false;
    }
    try {
      await Model.findOneAndUpdate(
        { sessionId },
        {
          $set: {
            sessionId,
            kind,
            data,
            expiresAt: new Date(data.expiresAt || Date.now() + this.ttlMs),
          },
        },
        { upsert: true }
      );
      return true;
    } catch (err) {
      if (isMongoRequired()) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      console.warn('[PracticeSession] MongoDB write warning:', err?.message || err);
      return false;
    }
  }

  async loadSessionFromDb(sessionId, kind = 'multi') {
    if (!isValidSessionId(sessionId)) return null;
    const Model = getMongoPracticeSessionModel();
    if (!Model) {
      if (isMongoRequired()) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      return null;
    }
    try {
      const doc = await Model.findOne({ sessionId, kind }).lean();
      if (doc && doc.data) {
        if (doc.data.expiresAt && Date.now() > doc.data.expiresAt) {
          await Model.deleteOne({ sessionId }).catch(() => {});
          return null;
        }
        return doc.data;
      }
      return null;
    } catch (err) {
      if (isMongoRequired()) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      return null;
    }
  }

  async createSessionAsync(question) {
    const id = crypto.randomUUID();
    const now = Date.now();
    const entry = {
      id,
      question: { ...question },
      createdAt: now,
      expiresAt: now + this.ttlMs,
    };

    const Model = getMongoPracticeSessionModel();
    if (Model) {
      await this.saveSessionToDb(id, 'single', entry);
      return id;
    }
    if (isMongoRequired()) {
      throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
    }

    this.cleanupExpired();
    this.sessions.set(id, entry);
    return id;
  }

  async getSessionAsync(id) {
    if (!isValidSessionId(id)) return null;
    const Model = getMongoPracticeSessionModel();
    if (Model) {
      return await this.loadSessionFromDb(id, 'single');
    }
    if (isMongoRequired()) {
      throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
    }
    return this.getSession(id);
  }

  async evaluateAnswerAsync(sessionQuestionId, userAnswer) {
    if (!isValidSessionId(sessionQuestionId)) {
      throw new AIError('Invalid practice session question ID.', 'INVALID_SESSION_ID', 400);
    }
    const entry = await this.getSessionAsync(sessionQuestionId);
    return this.evaluateAnswerFromEntry(sessionQuestionId, entry, userAnswer);
  }

  async createMultiQuestionSessionAsync(config, questions) {
    const Model = getMongoPracticeSessionModel();
    if (Model || isMongoRequired()) {
      if (!Model) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      const sessionId = crypto.randomUUID();
      const now = Date.now();
      const sessionQuestions = (questions || []).map((q) => {
        const qId = crypto.randomUUID();
        return {
          id: qId,
          fullQuestion: { ...q },
          sanitizedQuestion: this.getSanitizedQuestion(q, qId),
        };
      });
      const sessionData = {
        sessionId,
        config: { ...config },
        questions: sessionQuestions,
        createdAt: now,
        expiresAt: now + this.ttlMs,
        submitted: false,
        answers: {},
        currentIndex: 0,
      };
      await this.saveSessionToDb(sessionId, 'multi', sessionData);
      return {
        sessionId,
        questions: sessionQuestions.map((sq) => sq.sanitizedQuestion),
      };
    }

    return this.createMultiQuestionSession(config, questions, { persistToDisk: true });
  }

  async getMultiQuestionSessionAsync(sessionId) {
    if (!isValidSessionId(sessionId)) return null;
    const Model = getMongoPracticeSessionModel();
    if (Model) {
      return await this.loadSessionFromDb(sessionId, 'multi');
    }
    if (isMongoRequired()) {
      throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
    }
    return this.getMultiQuestionSession(sessionId);
  }

  async getSanitizedSessionAsync(sessionId) {
    if (!isValidSessionId(sessionId)) return null;
    const session = await this.getMultiQuestionSessionAsync(sessionId);
    return this.formatSanitizedSession(session);
  }

  async updateSessionProgressAsync(sessionId, progress = {}) {
    if (!isValidSessionId(sessionId)) return false;

    const Model = getMongoPracticeSessionModel();
    if (Model || isMongoRequired()) {
      if (!Model) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
      const existing = await this.loadSessionFromDb(sessionId, 'multi');
      if (!existing || existing.submitted) return false;

      const validQuestionIds = new Set((existing.questions || []).map((q) => q.id));
      const setPatch = {};

      if (progress.answers && typeof progress.answers === 'object' && !Array.isArray(progress.answers)) {
        for (const [k, v] of Object.entries(progress.answers)) {
          if (validQuestionIds.has(k) && isValidSessionId(k)) {
            setPatch[`data.answers.${k}`] = v;
          }
        }
      }
      if (typeof progress.currentIndex === 'number' && Number.isInteger(progress.currentIndex) && progress.currentIndex >= 0) {
        const maxIdx = Math.max(0, (existing.questions?.length || 1) - 1);
        setPatch['data.currentIndex'] = Math.min(progress.currentIndex, maxIdx);
      }

      if (Object.keys(setPatch).length === 0) return true;

      try {
        const updatedDoc = await Model.findOneAndUpdate(
          {
            sessionId,
            kind: 'multi',
            'data.submitted': false,
            expiresAt: { $gt: new Date() },
          },
          { $set: setPatch },
          { new: true }
        ).lean();
        return Boolean(updatedDoc);
      } catch (err) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
    }

    return this.updateSessionProgress(sessionId, progress);
  }

  async submitMultiQuestionSessionAsync(sessionId, userAnswers = {}) {
    if (!isValidSessionId(sessionId)) {
      throw new AIError('Invalid practice session ID.', 'INVALID_SESSION_ID', 400);
    }

    const Model = getMongoPracticeSessionModel();
    if (Model || isMongoRequired()) {
      if (!Model) {
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }

      const existing = await this.loadSessionFromDb(sessionId, 'multi');
      if (!existing) {
        throw new AIError(
          'Practice session not found or has expired. Please generate a new practice set.',
          'SESSION_NOT_FOUND',
          404
        );
      }
      if (existing.submitted && existing.submissionResult) {
        return existing.submissionResult;
      }

      const submissionResult = this.evaluateMultiQuestionSubmission(existing, userAnswers);
      const validQuestionIds = new Set((existing.questions || []).map((q) => q.id));
      const answerPatch = {};
      if (userAnswers && typeof userAnswers === 'object' && !Array.isArray(userAnswers)) {
        for (const [k, v] of Object.entries(userAnswers)) {
          if (validQuestionIds.has(k) && isValidSessionId(k)) {
            answerPatch[`data.answers.${k}`] = v;
          }
        }
      }

      try {
        // Atomic lock: only the first submission transitions data.submitted false -> true.
        const locked = await Model.findOneAndUpdate(
          {
            sessionId,
            kind: 'multi',
            'data.submitted': false,
          },
          {
            $set: {
              ...answerPatch,
              'data.submitted': true,
              'data.submissionResult': submissionResult,
            },
          },
          { new: true }
        ).lean();

        if (locked?.data?.submissionResult) {
          return locked.data.submissionResult;
        }

        // Another concurrent request won the lock; return the persisted idempotent result.
        const winner = await Model.findOne({ sessionId, kind: 'multi' }).lean();
        if (winner?.data?.submissionResult) {
          return winner.data.submissionResult;
        }

        throw new AIError(
          'Practice session not found or has expired. Please generate a new practice set.',
          'SESSION_NOT_FOUND',
          404
        );
      } catch (err) {
        if (err instanceof AIError) throw err;
        throw new AIError('Practice session storage is temporarily unavailable.', 'SESSION_STORE_UNAVAILABLE', 503);
      }
    }

    return this.submitMultiQuestionSession(sessionId, userAnswers);
  }

  /**
   * Removes expired sessions from memory maps and disk fallback directory.
   */
  cleanupExpired() {
    const now = Date.now();
    for (const [id, entry] of this.sessions.entries()) {
      if (now > entry.expiresAt) {
        this.sessions.delete(id);
      }
    }
    for (const [id, entry] of this.multiSessions.entries()) {
      if (now > entry.expiresAt) {
        this.multiSessions.delete(id);
        this.deleteSessionFromDisk(id);
      }
    }

    if (this.canUseDiskFallback()) {
      try {
        if (fs.existsSync(SESSIONS_DIR)) {
          for (const filename of fs.readdirSync(SESSIONS_DIR)) {
            if (!filename.endsWith('.json')) continue;
            const id = filename.slice(0, -5);
            if (!isValidSessionId(id)) continue;
            const fullPath = path.join(SESSIONS_DIR, filename);
            try {
              const raw = fs.readFileSync(fullPath, 'utf8');
              const parsed = JSON.parse(raw);
              if (!parsed?.expiresAt || now > parsed.expiresAt) {
                fs.unlinkSync(fullPath);
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }
  }

  /**
   * Returns current active session count (for diagnostics / testing).
   */
  getActiveSessionCount() {
    this.cleanupExpired();
    return this.sessions.size + this.multiSessions.size;
  }
}

export const practiceSessionService = new PracticeSessionService();
