import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { startTestServer, stopTestServer } from '../setup/testServer.js';
import { authService } from '../../backend/src/services/auth.service.js';

function withMockedHttpsGet(mockImpl, fn) {
  const originalGet = https.get;
  https.get = mockImpl;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      https.get = originalGet;
    });
}

function createFakeHttpsGet({ statusCode = 200, body = '', error = null, triggerTimeout = false }) {
  return (_url, _opts, cb) => {
    const req = new EventEmitter();
    req.destroy = () => {};
    process.nextTick(() => {
      if (triggerTimeout) {
        req.emit('timeout');
        return;
      }
      if (error) {
        req.emit('error', error);
        return;
      }
      const res = new EventEmitter();
      res.statusCode = statusCode;
      cb(res);
      if (body !== '') {
        res.emit('data', Buffer.from(body));
      }
      res.emit('end');
    });
    return req;
  };
}

function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

describe('Authentication & Google OAuth System', () => {
  let baseUrl;
  let demoToken = '';
  let demoUser = null;

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  describe('GET /api/auth/config', () => {
    it('should return Google Client ID configuration metadata', async () => {
      const res = await fetch(`${baseUrl}/api/auth/config`);
      assert.equal(res.status, 200, 'HTTP status should be 200');

      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data, 'data payload should be present');
      assert.equal(typeof data.data.configured, 'boolean');
      assert.equal(typeof data.data.googleClientId, 'string');
    });
  });

  describe('POST /api/auth/google', () => {
    it('should return 400 INVALID_JSON when request body is malformed JSON', async () => {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{ malformed json',
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'INVALID_JSON');
    });

    it('should return 400 when credential token is missing in non-demo mode', async () => {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      assert.equal(res.status, 400, 'Missing credential should return 400');
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'MISSING_CREDENTIAL');
      assert.ok(data.error.includes('Google credential token is required'));
    });

    it('should return 401 when invalid google credential is provided (mocked tokeninfo)', async () => {
      await withMockedHttpsGet(
        createFakeHttpsGet({
          statusCode: 400,
          body: JSON.stringify({ error: 'invalid_token', error_description: 'Invalid Value' }),
        }),
        async () => {
          const res = await fetch(`${baseUrl}/api/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: 'invalid.bogus.jwt.token' }),
          });

          assert.equal(res.status, 401, 'Invalid Google token should return 401');
          const data = await res.json();
          assert.equal(data.success, false);
          assert.equal(data.code, 'AUTH_FAILED');
        }
      );
    });

    it('should fail closed with 503 AUTH_NOT_CONFIGURED when GOOGLE_CLIENT_ID is missing in production', async () => {
      await withEnv({ VERCEL: '1', GOOGLE_CLIENT_ID: '' }, async () => {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: 'some.valid.shaped.jwt' }),
        });

        assert.equal(res.status, 503);
        const data = await res.json();
        assert.equal(data.success, false);
        assert.equal(data.code, 'AUTH_NOT_CONFIGURED');
      });
    });

    it('should reject unverified Google email and mismatched audience with 401', async () => {
      await withEnv({ GOOGLE_CLIENT_ID: 'expected-client-id.apps.googleusercontent.com' }, async () => {
        await withMockedHttpsGet(
          createFakeHttpsGet({
            statusCode: 200,
            body: JSON.stringify({
              sub: '12345',
              email: 'unverified@example.com',
              email_verified: 'false',
              aud: 'expected-client-id.apps.googleusercontent.com',
            }),
          }),
          async () => {
            const res = await fetch(`${baseUrl}/api/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: 'token-unverified' }),
            });
            assert.equal(res.status, 401);
            const data = await res.json();
            assert.equal(data.code, 'EMAIL_NOT_VERIFIED');
          }
        );

        await withMockedHttpsGet(
          createFakeHttpsGet({
            statusCode: 200,
            body: JSON.stringify({
              sub: '12345',
              email: 'verified@example.com',
              email_verified: 'true',
              aud: 'wrong-client-id.apps.googleusercontent.com',
            }),
          }),
          async () => {
            const res = await fetch(`${baseUrl}/api/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: 'token-wrong-aud' }),
            });
            assert.equal(res.status, 401);
            const data = await res.json();
            assert.equal(data.code, 'AUTH_FAILED');
          }
        );
      });
    });

    it('should map upstream Google tokeninfo 500, network error, and timeout to 503', async () => {
      await withEnv({ GOOGLE_CLIENT_ID: 'expected-client-id.apps.googleusercontent.com' }, async () => {
        await withMockedHttpsGet(createFakeHttpsGet({ statusCode: 500, body: 'Server Error' }), async () => {
          const res = await fetch(`${baseUrl}/api/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: 'token-500' }),
          });
          assert.equal(res.status, 503);
          const data = await res.json();
          assert.equal(data.code, 'AUTH_UPSTREAM_UNAVAILABLE');
        });

        await withMockedHttpsGet(createFakeHttpsGet({ error: new Error('ECONNRESET') }), async () => {
          const res = await fetch(`${baseUrl}/api/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: 'token-neterr' }),
          });
          assert.equal(res.status, 503);
          const data = await res.json();
          assert.equal(data.code, 'AUTH_UPSTREAM_UNAVAILABLE');
        });

        await withMockedHttpsGet(createFakeHttpsGet({ triggerTimeout: true }), async () => {
          const res = await fetch(`${baseUrl}/api/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: 'token-timeout' }),
          });
          assert.equal(res.status, 503);
          const data = await res.json();
          assert.equal(data.code, 'AUTH_UPSTREAM_TIMEOUT');
        });
      });
    });

    it('should block demo login with 403 DEMO_LOGIN_DISABLED when VERCEL=1', async () => {
      await withEnv({ VERCEL: '1', ALLOW_DEMO_LOGIN: undefined }, async () => {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isDemo: true, customUsername: 'BlockedDemo' }),
        });

        assert.equal(res.status, 403);
        const data = await res.json();
        assert.equal(data.success, false);
        assert.equal(data.code, 'DEMO_LOGIN_DISABLED');
      });
    });

    it('should allow demo login when VERCEL=1 and ALLOW_DEMO_LOGIN=true', async () => {
      await withEnv({ VERCEL: '1', ALLOW_DEMO_LOGIN: 'true' }, async () => {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isDemo: true, customUsername: 'AllowedDemoUser' }),
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.user.name, 'AllowedDemoUser');
        assert.match(data.user.email, /^demo-[0-9a-f]+@demo\.gateforge\.local$/);
      });
    });

    it('should isolate demo accounts and ignore arbitrary client email and picture', async () => {
      const res1 = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isDemo: true,
          demoUser: {
            name: 'Test GATE CS Aspirant',
            email: 'spoofed.admin@gateforge.ai',
            picture: 'https://evil.example/avatar.png',
          },
        }),
      });

      assert.equal(res1.status, 200, 'Demo login should return 200');
      const data1 = await res1.json();
      assert.equal(data1.success, true);
      assert.ok(data1.token.startsWith('gf_auth_'), 'Token should use gf_auth_ prefix');
      assert.equal(data1.user.name, 'Test GATE CS Aspirant');
      assert.match(data1.user.email, /^demo-[0-9a-f]+@demo\.gateforge\.local$/);
      assert.notEqual(data1.user.email, 'spoofed.admin@gateforge.ai');
      assert.equal(data1.user.picture, '');
      assert.equal(data1.isDemo, true);

      const res2 = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isDemo: true,
          customUsername: 'SecondIsolatedUser',
        }),
      });
      assert.equal(res2.status, 200);
      const data2 = await res2.json();
      assert.notEqual(data1.user.id, data2.user.id, 'Demo users must not share an account');
      assert.notEqual(data1.user.email, data2.user.email, 'Demo emails must be isolated');

      // Save for subsequent tests
      demoToken = data1.token;
      demoUser = data1.user;
    });

    it('should support choosing a custom username and stripping control characters', async () => {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isDemo: true,
          customUsername: 'Air1\u0000\u0007   Aspirant\n',
        }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.user.name, 'Air1 Aspirant');

      demoToken = data.token;
      demoUser = data.user;
    });

    it('should reject 1-char, 51-char, and non-string customUsername with 400 INVALID_USERNAME', async () => {
      const badValues = ['a', 'x'.repeat(51), 12345, ['ab'], { name: 'ab' }];
      for (const bad of badValues) {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isDemo: true, customUsername: bad }),
        });
        assert.equal(res.status, 400, `Expected 400 for customUsername=${JSON.stringify(bad)}`);
        const data = await res.json();
        assert.equal(data.code, 'INVALID_USERNAME');
      }
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return 401 when Authorization header is omitted', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(res.status, 401, 'Missing Authorization header should return 401');

      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'UNAUTHORIZED');
    });

    it('should return 401 when invalid session token is supplied', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer gf_auth_fake_invalid_token_123456' },
      });

      assert.equal(res.status, 401, 'Bogus session token should return 401');
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'INVALID_SESSION');
    });

    it('should return 401 when session token has expired', async () => {
      const expiredToken = authService.createSession(demoUser, { isDemo: true, ttlMs: -1000 });
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      assert.equal(res.status, 401);
      const data = await res.json();
      assert.equal(data.code, 'INVALID_SESSION');
    });

    it('should return 200 with authenticated user profile when valid token supplied', async () => {
      assert.ok(demoToken, 'Demo token should be established');
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${demoToken}` },
      });

      assert.equal(res.status, 200, 'Valid token should return 200');
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.user, 'User object should exist');
      assert.equal(data.user.email, demoUser.email);
      assert.equal(data.user.name, demoUser.name);
      assert.ok(data.user.stats, 'User stats object should exist');
    });
  });

  describe('PATCH /api/auth/profile', () => {
    it('should update user display name, strip control chars, and return updated profile', async () => {
      assert.ok(demoToken, 'Demo token should be established');
      const res = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${demoToken}`,
        },
        body: JSON.stringify({ name: 'Custom\u0000  GATE\tTopper' }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.user.name, 'Custom GATE Topper');

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${demoToken}` },
      });
      const meData = await meRes.json();
      assert.equal(meData.user.name, 'Custom GATE Topper');
    });

    it('should reject empty, 1-char, 51-char, and non-string usernames with 400 INVALID_USERNAME', async () => {
      assert.ok(demoToken);
      const badNames = ['   ', 'a', 'z'.repeat(51), 999, ['abc'], { a: 1 }, null];
      for (const bad of badNames) {
        const res = await fetch(`${baseUrl}/api/auth/profile`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${demoToken}`,
          },
          body: JSON.stringify({ name: bad }),
        });

        assert.equal(res.status, 400, `Expected 400 for name=${JSON.stringify(bad)}`);
        const data = await res.json();
        assert.equal(data.success, false);
        assert.equal(data.code, 'INVALID_USERNAME');
      }
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should terminate active session and invalidate session token', async () => {
      assert.ok(demoToken, 'Demo token should be established');

      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${demoToken}` },
      });

      assert.equal(logoutRes.status, 200, 'Logout should return 200');
      const logoutData = await logoutRes.json();
      assert.equal(logoutData.success, true);

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${demoToken}` },
      });
      assert.equal(meRes.status, 401, 'Invalidated token should return 401');
      const meData = await meRes.json();
      assert.equal(meData.code, 'INVALID_SESSION');
    });
  });

  describe('Google Returning-User Onboarding Lifecycle', () => {
    const clientId = 'expected-client-id.apps.googleusercontent.com';

    async function mockGoogleLogin(claims, customUsername) {
      return await withEnv({ GOOGLE_CLIENT_ID: clientId }, async () => {
        return await withMockedHttpsGet(
          createFakeHttpsGet({
            statusCode: 200,
            body: JSON.stringify({
              email_verified: 'true',
              aud: clientId,
              ...claims,
            }),
          }),
          async () => {
            const payload = { credential: `mock-jwt-${claims.sub}` };
            if (customUsername !== undefined) {
              payload.customUsername = customUsername;
            }
            const res = await fetch(`${baseUrl}/api/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            return { status: res.status, data: await res.json() };
          }
        );
      });
    }

    it('should complete full new-user onboarding and preserve custom username on returning logins', async () => {
      const sub = 'google-sub-lifecycle-001';

      // 1. First login without customUsername -> isNewUser: true, needsUsername: true, default Google name
      const first = await mockGoogleLogin({
        sub,
        email: 'first.lifecycle@example.com',
        name: 'Google Initial Name',
        picture: 'https://lh3.googleusercontent.com/avatar-v1.png',
      });
      assert.equal(first.status, 200);
      assert.equal(first.data.success, true);
      assert.equal(first.data.isNewUser, true);
      assert.equal(first.data.needsUsername, true);
      assert.equal(first.data.user.needsUsername, true);
      assert.equal(first.data.user.name, 'Google Initial Name');
      assert.equal(first.data.user.email, 'first.lifecycle@example.com');
      assert.equal(first.data.user.picture, 'https://lh3.googleusercontent.com/avatar-v1.png');

      // 2. Repeat login BEFORE confirming username -> isNewUser: false, needsUsername: true
      const repeat = await mockGoogleLogin({
        sub,
        email: 'first.lifecycle@example.com',
        name: 'Google Initial Name',
        picture: 'https://lh3.googleusercontent.com/avatar-v1.png',
      });
      assert.equal(repeat.status, 200);
      assert.equal(repeat.data.isNewUser, false);
      assert.equal(repeat.data.needsUsername, true);
      assert.equal(repeat.data.user.needsUsername, true);
      assert.equal(repeat.data.user.name, 'Google Initial Name');

      // 3. Confirm custom username via PATCH /api/auth/profile -> needsUsername flips false
      const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${repeat.data.token}`,
        },
        body: JSON.stringify({ name: 'GateTopper2027' }),
      });
      assert.equal(patchRes.status, 200);
      const patchData = await patchRes.json();
      assert.equal(patchData.success, true);
      assert.equal(patchData.user.name, 'GateTopper2027');
      assert.equal(patchData.user.needsUsername, false);

      // 4. GET /api/auth/me reflects updated name and needsUsername: false
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${repeat.data.token}` },
      });
      assert.equal(meRes.status, 200);
      const meData = await meRes.json();
      assert.equal(meData.user.name, 'GateTopper2027');
      assert.equal(meData.user.needsUsername, false);

      // 5. Logout & re-login WITHOUT customUsername (with updated Google name/email/picture)
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${repeat.data.token}` },
      });
      assert.equal(logoutRes.status, 200);

      const returning = await mockGoogleLogin({
        sub,
        email: 'updated.lifecycle@example.com',
        name: 'Different Google Name',
        picture: 'https://lh3.googleusercontent.com/avatar-v2.png',
      });
      assert.equal(returning.status, 200);
      assert.equal(returning.data.isNewUser, false);
      assert.equal(returning.data.needsUsername, false);
      assert.equal(returning.data.user.needsUsername, false);
      assert.equal(returning.data.user.name, 'GateTopper2027', 'Custom username must be preserved on returning login');
      assert.equal(returning.data.user.email, 'updated.lifecycle@example.com', 'Email should refresh from Google');
      assert.equal(returning.data.user.picture, 'https://lh3.googleusercontent.com/avatar-v2.png', 'Picture should refresh from Google');
    });

    it('should flip needsUsername to false when new user keeps default Google name via PATCH /api/auth/profile', async () => {
      const sub = 'google-sub-keep-default-002';

      const first = await mockGoogleLogin({
        sub,
        email: 'keep.default@example.com',
        name: 'Original Google Name',
        picture: 'https://lh3.googleusercontent.com/default.png',
      });
      assert.equal(first.status, 200);
      assert.equal(first.data.isNewUser, true);
      assert.equal(first.data.needsUsername, true);

      const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${first.data.token}`,
        },
        body: JSON.stringify({ name: 'Original Google Name' }),
      });
      assert.equal(patchRes.status, 200);
      const patchData = await patchRes.json();
      assert.equal(patchData.user.name, 'Original Google Name');
      assert.equal(patchData.user.needsUsername, false);

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${first.data.token}` },
      });
      const meData = await meRes.json();
      assert.equal(meData.user.needsUsername, false);

      const returning = await mockGoogleLogin({
        sub,
        email: 'keep.default@example.com',
        name: 'Renamed In Google',
        picture: 'https://lh3.googleusercontent.com/default-v2.png',
      });
      assert.equal(returning.status, 200);
      assert.equal(returning.data.isNewUser, false);
      assert.equal(returning.data.needsUsername, false);
      assert.equal(returning.data.user.needsUsername, false);
      assert.equal(returning.data.user.name, 'Original Google Name');
      assert.equal(returning.data.user.picture, 'https://lh3.googleusercontent.com/default-v2.png');
    });

    it('should support direct customUsername on new Google signup and explicit rename on returning login', async () => {
      const sub = 'google-sub-direct-custom-003';

      const signup = await mockGoogleLogin(
        {
          sub,
          email: 'direct.custom@example.com',
          name: 'Google Signup Name',
          picture: 'https://lh3.googleusercontent.com/direct.png',
        },
        'DirectHero'
      );
      assert.equal(signup.status, 200);
      assert.equal(signup.data.isNewUser, true);
      assert.equal(signup.data.needsUsername, false);
      assert.equal(signup.data.user.name, 'DirectHero');
      assert.equal(signup.data.user.needsUsername, false);

      const rename = await mockGoogleLogin(
        {
          sub,
          email: 'direct.custom@example.com',
          name: 'Google Signup Name',
          picture: 'https://lh3.googleusercontent.com/direct-v2.png',
        },
        'RenamedHero'
      );
      assert.equal(rename.status, 200);
      assert.equal(rename.data.isNewUser, false);
      assert.equal(rename.data.needsUsername, false);
      assert.equal(rename.data.user.name, 'RenamedHero');
      assert.equal(rename.data.user.needsUsername, false);
      assert.equal(rename.data.user.picture, 'https://lh3.googleusercontent.com/direct-v2.png');
    });

    it('formatUser should default needsUsername to false for legacy user docs', () => {
      const formatted = authService.formatUser({
        id: 'legacy-1',
        googleId: 'g-legacy',
        email: 'old@example.com',
        name: 'Old Custom Name',
      });
      assert.equal(formatted.needsUsername, false);
      assert.equal(formatted.name, 'Old Custom Name');
      assert.equal(formatted.email, 'old@example.com');
      assert.equal(formatted.id, 'legacy-1');
      assert.equal(formatted.googleId, 'g-legacy');
    });
  });

  describe('AuthService Unit Capabilities', () => {
    it('verifyGoogleCredential should reject missing or invalid tokens', async () => {
      await assert.rejects(
        async () => {
          await authService.verifyGoogleCredential('');
        },
        {
          message: /Missing or invalid Google credential token/,
        }
      );
    });

    it('incrementUserStats should update user question and session counters', async () => {
      const demoResult = await authService.loginWithDemo({
        name: 'Stats Student',
      });

      const user = demoResult.user;
      await authService.incrementUserStats(user.id, 'questionsAttempted', 3);
      await authService.incrementUserStats(user.id, 'correctAnswers', 2);

      const refreshedUser = await authService.getUserByToken(demoResult.token);
      assert.ok(refreshedUser, 'User should be found');
      assert.equal(refreshedUser.stats.questionsAttempted, 3);
      assert.equal(refreshedUser.stats.correctAnswers, 2);
    });
  });
});
