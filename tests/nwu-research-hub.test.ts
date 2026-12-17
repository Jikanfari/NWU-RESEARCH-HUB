import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
} from '../src/server/crypto.ts';
import {
  computeLocalRepositorySimilarity,
  resolveSafeStoragePath,
  extractTextFromDocument,
} from '../src/server/documentProcessor.ts';

test('Password hashing and verification via scrypt', async () => {
  const hash = await hashPassword('NwuKano2026!');
  assert.ok(hash.includes(':'));
  assert.equal(await verifyPassword('NwuKano2026!', hash), true);
  assert.equal(await verifyPassword('WrongPass!', hash), false);
});

test('Session token signing and verification', () => {
  const token = signSessionToken({
    userId: 42,
    uid: 'local:test42',
    email: 'student@nwu.edu.ng',
    role: 'student',
  });
  assert.ok(token.startsWith('nwu.'));
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.userId, 42);
  assert.equal(verified.role, 'student');
  assert.equal(verifySessionToken(`${token}tampered`), null);
});

test('Registration-number validation regex behavior', () => {
  const regex = new RegExp('^UG[0-9]{2}[A-Z]{2,5}[0-9]{3,5}$', 'i');
  assert.equal(regex.test('UG22SEN1010'), true);
  assert.equal(regex.test('UG21CSC1042'), true);
  assert.equal(regex.test('NWU/FCT/21/1042'), false);
  assert.equal(regex.test('UG2022SEN1010'), false);
  assert.equal(regex.test('BAD-REG-123'), false);
});

test('Storage path confinement blocks traversal characters', () => {
  const resolved = resolveSafeStoragePath('../../etc/passwd');
  assert.ok(resolved.includes('storage/documents/passwd'));
  assert.ok(!resolved.includes('/etc/passwd'));
});

test('Text extraction from plain text buffer and similarity comparison', async () => {
  const sampleBuffer = Buffer.from(
    'Abstract: Campus network intrusion detection for Northwest University Kano using Random Forest classifiers.\nKeywords: Cyber Security, Kano',
    'utf8',
  );
  const extracted = await extractTextFromDocument(sampleBuffer, 'text/plain', 'sample_thesis.txt');
  assert.ok(extracted.fullText.includes('Northwest University Kano'));
  assert.ok(extracted.pageCount >= 1);

  const sim = computeLocalRepositorySimilarity(
    'Campus network intrusion detection for Northwest University Kano using Random Forest classifiers in wireless networks.',
    [
      {
        id: 1,
        title: 'Campus IDS',
        authorName: 'Sadiq Umar',
        academicYear: 2024,
        fullText:
          'Campus network intrusion detection for Northwest University Kano using Random Forest classifiers and packet analysis.',
      },
    ],
  );
  assert.ok(sim.overallSimilarityPercent > 0);
  assert.equal(sim.matchedSources.length, 1);
});

const BASE_URL = process.env['TEST_BASE_URL'] || 'http://127.0.0.1:3000';

test('API integration: bootstrap, repository search, access control, and registration validation', async (t) => {
  // Run HTTP checks only when the server is reachable
  let reachable = false;
  try {
    const health = await fetch(`${BASE_URL}/api/health`);
    reachable = health.ok;
  } catch {
    reachable = false;
  }

  if (!reachable) {
    t.skip('Server not listening on port 3000 in isolated unit test run');
    return;
  }

  const bootRes = await fetch(`${BASE_URL}/api/bootstrap`);
  assert.equal(bootRes.status, 200);
  const bootJson = (await bootRes.json()) as { faculties: unknown[]; registrationNumberConfig: { regex: string } };
  assert.ok(bootJson.faculties.length > 0);

  // Unauthenticated protected route must return 401
  const unauthProjects = await fetch(`${BASE_URL}/api/projects`);
  assert.equal(unauthProjects.status, 401);

  // Invalid registration number must return 400 with clear format message
  const badRegRes = await fetch(`${BASE_URL}/api/auth/register-student`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test Student',
      registrationNumber: 'BAD-REG-123',
      email: 'badreg@nwu.edu.ng',
      password: 'Password123!',
    }),
  });
  assert.equal(badRegRes.status, 400);

  // Repository search
  const searchRes = await fetch(`${BASE_URL}/api/repository/documents?q=Kano`);
  assert.equal(searchRes.status, 200);
  const searchJson = (await searchRes.json()) as { documents: unknown[] };
  assert.ok(Array.isArray(searchJson.documents));
});
