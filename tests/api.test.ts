import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-e2e-'));

let baseUrl = '';
let server: { close: (cb: () => void) => void };
let closeDbFn: () => Promise<void>;

async function request(
  route: string,
  options: RequestInit & { cookie?: string } = {}
): Promise<{ status: number; json: Record<string, any>; setCookie?: string }> {
  const headers: Record<string, string> = {};
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: { ...headers, ...(options.headers as Record<string, string>) },
  });
  const setCookie = res.headers.get('set-cookie') || undefined;
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, json, setCookie };
}

describe('End-to-End API & Security Integration', () => {
  beforeAll(async () => {
    process.env.DATABASE_PATH = path.join(tempRoot, 'test.db');
    process.env.UPLOAD_DIR = path.join(tempRoot, 'uploads');
    process.env.SESSION_SECRET = 'test-secret-for-vitest';
    process.env.FAMILY_ACCESS_CODE = 'TEST-CODE-2026';

    const { createApp, ensureInitialized } = await import('../server/src/app.js');
    const { closeDb } = await import('../server/src/db/database.js');
    closeDbFn = closeDb;

    await ensureInitialized();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDbFn();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('enforces RBAC, approval-first submissions, photo upload optimization, and SQL inspector safety', async () => {
    const overview = await request('/api/family/overview');
    expect(overview.status).toBe(200);
    expect(overview.json.stats.totalMembers).toBe(12);
    expect(overview.json.stats.sampleDataActive).toBe(true);

    const viewerLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'guest@samplefamily.org',
        password: 'FamilyViewer2026!',
      }),
    });
    expect(viewerLogin.status).toBe(200);
    const viewerCookie = viewerLogin.setCookie!.split(';')[0];

    const viewerSub = await request('/api/submissions', {
      method: 'POST',
      cookie: viewerCookie,
      body: JSON.stringify({
        submissionType: 'new_person',
        contributorName: 'Clara',
        payload: { person: { fullName: 'Blocked Person' } },
      }),
    });
    expect(viewerSub.status).toBe(403);

    const viewerAdmin = await request('/api/admin/dashboard', { cookie: viewerCookie });
    expect(viewerAdmin.status).toBe(403);

    // 2b. Unauthenticated visitors cannot edit an existing record even with the Family Access Code
    const anonEdit = await request('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({
        submissionType: 'edit_person',
        targetPersonId: 'person_samuel',
        contributorName: 'Anonymous Visitor',
        familyAccessCode: 'TEST-CODE-2026',
        payload: { person: { fullName: 'Tampered Name' } },
      }),
    });
    expect(anonEdit.status).toBe(401);
    expect(anonEdit.json.code).toBe('AUTH_REQUIRED');

    // 2c. Unauthenticated visitors also cannot add a new relative connected to an existing person
    const anonRelative = await request('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({
        submissionType: 'new_person',
        contributorName: 'Anonymous Visitor',
        familyAccessCode: 'TEST-CODE-2026',
        payload: {
          person: { fullName: 'Unverified Relative' },
          relationships: [
            {
              type: 'parent_child',
              existingPersonId: 'person_samuel',
              newPersonRole: 'child',
              parentRole: 'father',
            },
          ],
        },
      }),
    });
    expect(anonRelative.status).toBe(401);
    expect(anonRelative.json.code).toBe('AUTH_REQUIRED');

    const contribLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'daniel@samplefamily.org',
        password: 'FamilyMember2026!',
      }),
    });
    expect(contribLogin.status).toBe(200);
    const contribCookie = contribLogin.setCookie!.split(';')[0];

    const testJpg = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 45, g: 90, b: 63 } },
    })
      .jpeg()
      .toBuffer();

    const fd = new FormData();
    fd.append('cropped', new Blob([new Uint8Array(testJpg)], { type: 'image/jpeg' }), 'crop.jpg');
    fd.append('original', new Blob([new Uint8Array(testJpg)], { type: 'image/jpeg' }), 'orig.jpg');

    const uploadRes = await request('/api/uploads/photo', {
      method: 'POST',
      cookie: contribCookie,
      body: fd,
    });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.json.photo.status).toBe('pending');

    const contribSub = await request('/api/submissions', {
      method: 'POST',
      cookie: contribCookie,
      body: JSON.stringify({
        submissionType: 'new_person',
        contributorName: 'Daniel Alderwood',
        payload: {
          person: {
            fullName: 'Eleanor Ancestor',
            birthDate: '1875',
            isLiving: false,
            photoId: uploadRes.json.photo.id,
          },
          relationships: [
            {
              type: 'parent_child',
              existingPersonId: 'person_hannah',
              newPersonRole: 'parent',
              parentRole: 'mother',
            },
          ],
        },
      }),
    });
    expect(contribSub.status).toBe(201);
    expect(contribSub.json.submission.status).toBe('pending');

    const selfApprove = await request(
      `/api/admin/submissions/${contribSub.json.submission.id}/approve`,
      { method: 'POST', cookie: contribCookie }
    );
    expect(selfApprove.status).toBe(403);

    const treeBefore = await request('/api/family/tree');
    expect(treeBefore.json.persons.some((p: any) => p.fullName === 'Eleanor Ancestor')).toBe(false);

    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@samplefamily.org',
        password: 'HeritageAdmin2026!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = adminLogin.setCookie!.split(';')[0];

    const approveRes = await request(
      `/api/admin/submissions/${contribSub.json.submission.id}/approve`,
      { method: 'POST', cookie: adminCookie, body: JSON.stringify({ note: 'Verified' }) }
    );
    expect(approveRes.status).toBe(200);

    const treeAfter = await request('/api/family/tree', { cookie: adminCookie });
    const eleanor = treeAfter.json.persons.find((p: any) => p.fullName === 'Eleanor Ancestor');
    const hannah = treeAfter.json.persons.find((p: any) => p.id === 'person_hannah');
    expect(eleanor).toBeTruthy();
    expect(eleanor.photoUrl).toContain('/uploads/profiles/');
    expect(eleanor.generation).toBe(1);
    expect(hannah.generation).toBe(2);

    const okSql = await request('/api/admin/sql-inspect', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ sql: 'SELECT id, full_name FROM persons LIMIT 5' }),
    });
    expect(okSql.status).toBe(200);
    expect(okSql.json.rows.length).toBe(5);

    const blockedWrite = await request('/api/admin/sql-inspect', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ sql: 'DELETE FROM persons' }),
    });
    expect(blockedWrite.status).toBe(403);

    const blockedSessions = await request('/api/admin/sql-inspect', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ sql: 'SELECT * FROM sessions' }),
    });
    expect(blockedSessions.status).toBe(403);

    const clearRes = await request('/api/admin/sample-data/clear', {
      method: 'POST',
      cookie: adminCookie,
    });
    expect(clearRes.status).toBe(200);

    const treeClean = await request('/api/family/tree', { cookie: adminCookie });
    expect(treeClean.json.stats.sampleDataActive).toBe(false);
    expect(treeClean.json.persons.length).toBe(1);
    expect(treeClean.json.persons[0].fullName).toBe('Eleanor Ancestor');
  });
});
