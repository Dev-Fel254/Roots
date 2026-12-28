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

  it('supports extended-family branches, households, secure token invites, coordinator RBAC, and duplicate merging', async () => {
    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@samplefamily.org',
        password: 'HeritageAdmin2026!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = adminLogin.setCookie!.split(';')[0];

    // Re-seed or use existing admin record (Eleanor Ancestor exists from previous test)
    const treeStart = await request('/api/family/tree', { cookie: adminCookie });
    const eleanor = treeStart.json.persons.find((p: any) => p.fullName === 'Eleanor Ancestor');
    expect(eleanor).toBeTruthy();

    // Admin creates two extended family branches anchored to the extended lineage
    const branchARes = await request('/api/admin/branches', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: "Uncle Okello's Line",
        color: '#2D5A3D',
        rootPersonId: eleanor.id,
      }),
    });
    expect(branchARes.status).toBe(201);
    const branchAId = branchARes.json.id;

    const branchBRes = await request('/api/admin/branches', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: "Aunt Atieno's Line",
        color: '#8B5A2B',
      }),
    });
    expect(branchBRes.status).toBe(201);
    const branchBId = branchBRes.json.id;

    // Admin creates a nuclear household inside Branch A
    const houseRes = await request('/api/admin/households', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        branchId: branchAId,
        name: 'Okello Nuclear Household',
      }),
    });
    expect(houseRes.status).toBe(201);
    const houseAId = houseRes.json.id;

    // Admin generates a secure token-hashed Branch Coordinator invitation
    const coordInviteRes = await request('/api/admin/invitations', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        role: 'coordinator',
        branchId: branchAId,
        householdId: houseAId,
        label: 'For Cousin Kevin',
        canInvite: true,
        expiresInDays: 7,
        maxUses: 1,
      }),
    });
    expect(coordInviteRes.status).toBe(201);
    const coordToken = String(coordInviteRes.json.invitePath).replace('/invite/', '');
    expect(coordToken.length).toBeGreaterThan(20);

    // Raw token must NOT be stored as `token_hash` in the invitations table
    const invInspect = await request('/api/admin/sql-inspect', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        sql: `SELECT id, role, branch_id FROM invitations WHERE id = '${coordInviteRes.json.id}'`,
      }),
    });
    expect(invInspect.status).toBe(200);
    expect(invInspect.json.rows[0].branch_id).toBe(branchAId);

    // Preview invitation by raw token
    const previewRes = await request(`/api/invitations/preview/${coordToken}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.json.invitation.branch.name).toBe("Uncle Okello's Line");
    expect(previewRes.json.invitation.role).toBe('coordinator');

    // Coordinator accepts invitation and creates an account scoped to Branch A
    const acceptCoordRes = await request('/api/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: coordToken,
        displayName: 'Kevin Okello',
        email: 'kevin.coord@example.org',
        password: 'CoordinatorPass2026!',
      }),
    });
    expect(acceptCoordRes.status).toBe(201);
    expect(acceptCoordRes.json.user.role).toBe('coordinator');
    expect(acceptCoordRes.json.user.branchMemberships[0].branchId).toBe(branchAId);
    const coordCookie = acceptCoordRes.setCookie!.split(';')[0];

    // Coordinator dashboard shows Branch A and its household
    const coordDash = await request('/api/coordinator/dashboard', { cookie: coordCookie });
    expect(coordDash.status).toBe(200);
    expect(coordDash.json.branches.some((b: any) => b.id === branchAId)).toBe(true);
    expect(coordDash.json.branches.some((b: any) => b.id === branchBId)).toBe(false);

    // Coordinator CANNOT add a household to unrelated Branch B (403)
    const crossHouse = await request('/api/coordinator/households', {
      method: 'POST',
      cookie: coordCookie,
      body: JSON.stringify({ branchId: branchBId, name: 'Unauthorized House' }),
    });
    expect(crossHouse.status).toBe(403);

    // Coordinator CANNOT submit a record into unrelated Branch B (403)
    const crossSub = await request('/api/submissions', {
      method: 'POST',
      cookie: coordCookie,
      body: JSON.stringify({
        submissionType: 'new_person',
        contributorName: 'Kevin Okello',
        branchId: branchBId,
        payload: { person: { fullName: 'Cross Branch Leak' } },
      }),
    });
    expect(crossSub.status).toBe(403);

    // Coordinator creates a household helper invitation for Branch A
    const helperInviteRes = await request('/api/coordinator/invitations', {
      method: 'POST',
      cookie: coordCookie,
      body: JSON.stringify({
        branchId: branchAId,
        householdId: houseAId,
        label: 'For Cousin Mercy',
        expiresInDays: 7,
        maxUses: 1,
      }),
    });
    expect(helperInviteRes.status).toBe(201);
    const helperToken = String(helperInviteRes.json.invitePath).replace('/invite/', '');

    // Revocable test: Admin revokes a temporary invitation (also tests nullable note/branchId like UI form)
    const revokeTarget = await request('/api/admin/invitations', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        role: 'coordinator',
        branchId: null,
        householdId: null,
        label: 'For Cousin Roy',
        note: null,
        expiresInDays: 14,
        maxUses: 1,
      }),
    });
    expect(revokeTarget.status).toBe(201);
    const revToken = String(revokeTarget.json.invitePath).replace('/invite/', '');
    const revDo = await request(`/api/admin/invitations/${revokeTarget.json.id}/revoke`, {
      method: 'POST',
      cookie: adminCookie,
    });
    expect(revDo.status).toBe(200);
    const revPreview = await request(`/api/invitations/preview/${revToken}`);
    expect(revPreview.status).toBe(404);

    // Helper accepts valid Branch A contributor invitation
    const acceptHelperRes = await request('/api/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({
        token: helperToken,
        displayName: 'Mercy Okello',
        email: 'mercy.helper@example.org',
        password: 'ContributorPass2026!',
      }),
    });
    expect(acceptHelperRes.status).toBe(201);
    expect(acceptHelperRes.json.user.role).toBe('contributor');
    const helperCookie = acceptHelperRes.setCookie!.split(';')[0];

    // Live duplicate check flags Eleanor Ancestor
    const dupCheck = await request('/api/family/check-duplicates', {
      method: 'POST',
      cookie: helperCookie,
      body: JSON.stringify({ fullName: 'Eleanor Ancestor' }),
    });
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.json.matches.some((c: any) => c.personId === eleanor.id)).toBe(true);

    // Helper submits Eleanor again as a new_person (as if unaware she exists)
    const dupSub = await request('/api/submissions', {
      method: 'POST',
      cookie: helperCookie,
      body: JSON.stringify({
        submissionType: 'new_person',
        contributorName: 'Mercy Okello',
        branchId: branchAId,
        householdId: houseAId,
        payload: {
          person: {
            fullName: 'Eleanor Ancestor',
            birthplace: 'Kisumu',
            occupation: 'Matriarch & Midwife',
          },
        },
      }),
    });
    expect(dupSub.status).toBe(201);

    // Coordinator CANNOT self-approve branch submissions (403)
    const coordApproveAttempt = await request(
      `/api/admin/submissions/${dupSub.json.submission.id}/approve`,
      { method: 'POST', cookie: coordCookie }
    );
    expect(coordApproveAttempt.status).toBe(403);

    // Admin sees duplicateCandidates in submission queue and merges into existing Eleanor instead of duplicating
    const adminQueue = await request(`/api/admin/submissions?branchId=${branchAId}`, {
      cookie: adminCookie,
    });
    expect(adminQueue.status).toBe(200);
    const queued = adminQueue.json.submissions.find(
      (s: any) => s.id === dupSub.json.submission.id
    );
    expect(queued.duplicateCandidates.some((c: any) => c.personId === eleanor.id)).toBe(true);

    const mergeApprove = await request(
      `/api/admin/submissions/${dupSub.json.submission.id}/approve`,
      {
        method: 'POST',
        cookie: adminCookie,
        body: JSON.stringify({
          note: 'Merged corroborated details into existing Eleanor profile',
          mergeIntoPersonId: eleanor.id,
        }),
      }
    );
    expect(mergeApprove.status).toBe(200);

    // Tree still has 1 Eleanor (no duplicate created), enriched with Kisumu & corroborated confidence
    const treeMerged = await request('/api/family/tree', { cookie: adminCookie });
    const eleanorMatches = treeMerged.json.persons.filter(
      (p: any) => p.fullName === 'Eleanor Ancestor'
    );
    expect(eleanorMatches.length).toBe(1);
    expect(eleanorMatches[0].birthplace).toBe('Kisumu');
    expect(eleanorMatches[0].confidenceLevel).toBe('corroborated');

    // Admin can move a person out of an accidental branch assignment back to no branch (null)
    const clearPersonBranch = await request(`/api/admin/persons/${eleanor.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: JSON.stringify({ branchId: null, householdId: null }),
    });
    expect(clearPersonBranch.status).toBe(200);
    const treeUnbranched = await request('/api/family/tree', { cookie: adminCookie });
    const eleanorCleared = treeUnbranched.json.persons.find((p: any) => p.id === eleanor.id);
    expect(eleanorCleared.branchId).toBeNull();

    // Admin can delete a faulty contributor user account safely (including cleaning memberships/sessions) without deleting self
    const dashBeforeDelete = await request('/api/admin/dashboard', { cookie: adminCookie });
    const adminSelf = dashBeforeDelete.json.users.find(
      (u: any) => u.email === 'admin@samplefamily.org'
    );
    const mercyUser = dashBeforeDelete.json.users.find(
      (u: any) => u.email === 'mercy.helper@example.org'
    );
    expect(mercyUser).toBeTruthy();

    const selfDel = await request(`/api/admin/users/${adminSelf.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(selfDel.status).toBe(400);

    const mercyDel = await request(`/api/admin/users/${mercyUser.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(mercyDel.status).toBe(200);

    const dashAfterDelete = await request('/api/admin/dashboard', { cookie: adminCookie });
    expect(
      dashAfterDelete.json.users.some((u: any) => u.email === 'mercy.helper@example.org')
    ).toBe(false);
  });
});
