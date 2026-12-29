import { connectToDatabase, isDatabaseConnected } from '../backend/src/config/db.js';
import { requestHandler, analyticsService } from '../backend/src/server.js';

let initInFlight = null;
let initialized = false;

async function ensureInitialized() {
  if (initialized && isDatabaseConnected()) {
    return true;
  }

  if (initInFlight) {
    return initInFlight;
  }

  initInFlight = (async () => {
    try {
      const connected = await connectToDatabase();
      if (connected) {
        await analyticsService.ensureSynced();
        initialized = true;
        return true;
      }
      initialized = false;
      return false;
    } catch (err) {
      initialized = false;
      console.warn('[Vercel API] Cold start initialization warning:', err?.message || err);
      return false;
    } finally {
      initInFlight = null;
    }
  })();

  return initInFlight;
}

export default async function handler(req, res) {
  try {
    await ensureInitialized();
    return await requestHandler(req, res);
  } catch (err) {
    console.error('[Vercel API] Unhandled invocation error:', err?.message || err);
    if (!res.headersSent) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-session-id, x-admin-api-key');
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: false,
          error: 'Internal server error.',
          code: 'INTERNAL_SERVER_ERROR',
        })
      );
    }
  }
}
