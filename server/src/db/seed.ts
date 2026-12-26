import type { DbAdapter } from './types.js';
import { env } from '../config/env.js';
import { hashPassword, nowIso } from '../utils/security.js';

export async function seedDefaultSettings(db: DbAdapter): Promise<void> {
  const ts = nowIso();
  const defaults: Array<[string, string]> = [
    ['family_title', 'The Alderwood & Brooks Family (SAMPLE DATA)'],
    [
      'family_subtitle',
      'Preserving our shared roots, voices, and milestones across generations.',
    ],
    [
      'about_story',
      'Roots & Branches is our shared family archive. Every relative—past and present—has a place here. Information from written records is distinguished from family stories passed down by word of mouth.',
    ],
    ['sample_data_active', 'true'],
    ['family_access_code', env.familyAccessCode],
    ['allow_public_submissions', 'true'],
    ['privacy_hide_living_birthdays', 'true'],
  ];

  for (const [k, v] of defaults) {
    await db.execute(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO NOTHING`,
      [k, v, ts]
    );
  }
}

export async function seedDemoData(
  db: DbAdapter,
  force = false
): Promise<{ seeded: boolean }> {
  const existingRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM persons'
  );
  const userRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM users'
  );

  const existingCount = Number(existingRow?.cnt ?? 0);
  const userCount = Number(userRow?.cnt ?? 0);

  if (!force && (existingCount > 0 || userCount > 0)) {
    await seedDefaultSettings(db);
    return { seeded: false };
  }

  const ts = nowIso();
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD || 'HeritageAdmin2026!';
  const contributorPassword = process.env.DEMO_CONTRIBUTOR_PASSWORD || 'FamilyMember2026!';
  const viewerPassword = process.env.DEMO_VIEWER_PASSWORD || 'FamilyViewer2026!';

  await db.transaction(async (tx) => {
    if (force) {
      await tx.execScript(`
        DELETE FROM approval_history;
        DELETE FROM submission_changes;
        DELETE FROM submissions;
        DELETE FROM family_stories;
        DELETE FROM relationships;
        DELETE FROM persons;
        DELETE FROM branch_memberships;
        DELETE FROM households;
        DELETE FROM family_branches;
        DELETE FROM photographs;
        DELETE FROM activity_logs;
      `);
    }

    const defaults: Array<[string, string]> = [
      ['family_title', 'The Alderwood & Brooks Family (SAMPLE DATA)'],
      [
        'family_subtitle',
        'Preserving our shared roots, voices, and milestones across generations.',
      ],
      [
        'about_story',
        'Roots & Branches is our shared family archive. Every relative—past and present—has a place here. Information from written records is distinguished from family stories passed down by word of mouth.',
      ],
      ['sample_data_active', 'true'],
      ['family_access_code', env.familyAccessCode],
      ['allow_public_submissions', 'true'],
      ['privacy_hide_living_birthdays', 'true'],
    ];

    for (const [k, v] of defaults) {
      await tx.execute(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO NOTHING`,
        [k, v, ts]
      );
    }

    const insertUserSql = `
      INSERT INTO users (id, email, display_name, password_hash, role, linked_person_id, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `;

    await tx.execute(insertUserSql, [
      'user_admin_sample',
      'admin@samplefamily.org',
      'Elena Alderwood (Sample Admin)',
      hashPassword(adminPassword),
      'admin',
      'person_elena',
      ts,
      ts,
    ]);
    await tx.execute(insertUserSql, [
      'user_contrib_sample',
      'daniel@samplefamily.org',
      'Daniel Alderwood (Sample Contributor)',
      hashPassword(contributorPassword),
      'contributor',
      'person_daniel',
      ts,
      ts,
    ]);
    await tx.execute(insertUserSql, [
      'user_viewer_sample',
      'guest@samplefamily.org',
      'Clara Viewer (Sample Viewer)',
      hashPassword(viewerPassword),
      'viewer',
      null,
      ts,
      ts,
    ]);

    const insertBranchSql = `
      INSERT INTO family_branches (id, name, description, root_person_id, color, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `;
    await tx.execute(insertBranchSql, [
      'branch_alderwood',
      'Alderwood Line (Sample)',
      'Sample paternal branch descending from Samuel and Hannah Alderwood.',
      'person_samuel',
      '#1B3B2B',
      ts,
      ts,
    ]);
    await tx.execute(insertBranchSql, [
      'branch_brooks',
      'Brooks Line (Sample)',
      'Sample maternal branch descending from George and Mary Brooks.',
      'person_george',
      '#8B5E3C',
      ts,
      ts,
    ]);

    const insertPersonSql = `
      INSERT INTO persons (
        id, full_name, other_names, gender, birth_date, birth_year, birth_date_approx,
        death_date, death_year, death_date_approx, is_living, birthplace, residence,
        occupation, biography, photo_id, avatar_config, branch_id, confidence_level,
        confidence_source, visibility, hide_exact_birth_for_living, is_sample, created_by,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 1, 'user_admin_sample', ?, ?)
    `;

    const samplePersons: unknown[][] = [
      [
        'person_samuel',
        'Samuel Alderwood',
        'Grandpa Sam',
        'male',
        '1898',
        1898,
        1,
        '1964',
        1964,
        1,
        0,
        'Unknown village near Riverford',
        'Meadowbrook',
        'Stonemason & orchard keeper',
        'SAMPLE DATA: Remembered by grandchildren for planting the old walnut tree behind the stone cottage. Exact birth month and birthplace are not yet documented.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'bald',
          hairColor: '#A9A9AE',
          clothingStyle: 'vest',
          clothingColor: '#5C4033',
          accessory: 'mustache',
          expression: 'gentle',
          backgroundTone: '#EFE7DF',
        }),
        'branch_alderwood',
        'oral_history',
        'Family stories recounted by Arthur Alderwood in 1988.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_hannah',
        'Hannah Alderwood',
        null,
        'female',
        null,
        null,
        1,
        null,
        null,
        0,
        0,
        null,
        'Meadowbrook',
        'Seamstress',
        'SAMPLE DATA: Known through oral family accounts as a skilled quilt maker. Maiden name and exact birth/death years remain unknown.',
        JSON.stringify({
          skinTone: '#F7D7C4',
          hairStyle: 'bun',
          hairColor: '#A9A9AE',
          clothingStyle: 'traditional',
          clothingColor: '#7A3E48',
          accessory: 'round_glasses',
          expression: 'serene',
          backgroundTone: '#F5EFE2',
        }),
        'branch_alderwood',
        'unknown',
        'Name remembered orally; no civil certificate located yet.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_george',
        'George Brooks',
        null,
        'male',
        '1904-03-14',
        1904,
        0,
        '1979-11-02',
        1979,
        0,
        0,
        'Harborview',
        'Harborview',
        'Carpenter & boatbuilder',
        'SAMPLE DATA: Documented in parish and municipal archives of Harborview.',
        JSON.stringify({
          skinTone: '#D49E7A',
          hairStyle: 'parted',
          hairColor: '#E5E7EB',
          clothingStyle: 'jacket',
          clothingColor: '#3D4F63',
          accessory: 'hat',
          expression: 'proud',
          backgroundTone: '#E7EBF0',
        }),
        'branch_brooks',
        'documented',
        'Harborview Parish Registry & 1940 Census.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_mary',
        'Mary Brooks (née Hollis)',
        'Nana Mary',
        'female',
        '1908-07-22',
        1908,
        0,
        '1991-02-19',
        1991,
        0,
        0,
        'Oakridge',
        'Harborview',
        'Primary school teacher',
        'SAMPLE DATA: Taught reading for 34 years and kept handwritten notebooks of family recipes.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'wavy',
          hairColor: '#A9A9AE',
          clothingStyle: 'collar',
          clothingColor: '#4F6D58',
          accessory: 'earrings',
          expression: 'warm',
          backgroundTone: '#E9EFE7',
        }),
        'branch_brooks',
        'verified',
        'Birth certificate & family bible held by Clara Alderwood.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_arthur',
        'Arthur Alderwood',
        'Artie',
        'male',
        '1932-05-09',
        1932,
        0,
        '2012-09-18',
        2012,
        0,
        0,
        'Meadowbrook',
        'Greenfield',
        'Railway engineer',
        'SAMPLE DATA: First member of the Alderwood family to move to Greenfield; recorded many early oral histories on cassette tapes.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'short',
          hairColor: '#A9A9AE',
          clothingStyle: 'collar',
          clothingColor: '#1B3B2B',
          accessory: 'glasses',
          expression: 'warm',
          backgroundTone: '#E9EFE7',
        }),
        'branch_alderwood',
        'verified',
        'Civil birth and marriage certificates.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_clara',
        'Clara Alderwood (née Brooks)',
        null,
        'female',
        '1936-10-12',
        1936,
        0,
        null,
        null,
        0,
        1,
        'Harborview',
        'Greenfield',
        'Retired botanist & archivist',
        'SAMPLE DATA: Custodian of the family photo albums and handwritten letters.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'curly',
          hairColor: '#E5E7EB',
          clothingStyle: 'sweater',
          clothingColor: '#A67C37',
          accessory: 'round_glasses',
          expression: 'warm',
          backgroundTone: '#F5EFE2',
        }),
        'branch_brooks',
        'verified',
        'Personal records confirmed by Clara.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_evelyn',
        'Evelyn Brooks',
        'Aunt Evie',
        'female',
        '1939',
        1939,
        0,
        '2018',
        2018,
        0,
        0,
        'Harborview',
        'Portside',
        'Librarian',
        'SAMPLE DATA: Helped organize the Harborview local history collection.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'bun',
          hairColor: '#7C5032',
          clothingStyle: 'sweater',
          clothingColor: '#5E4B6E',
          accessory: 'glasses',
          expression: 'gentle',
          backgroundTone: '#E5ECEA',
        }),
        'branch_brooks',
        'documented',
        'Harborview library retirement records.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_thomas',
        'Thomas Alderwood',
        'Tom',
        'male',
        '1963-04-21',
        1963,
        0,
        null,
        null,
        0,
        1,
        'Greenfield',
        'Greenfield',
        'Architect',
        'SAMPLE DATA: Designed the family cabin near Cedar Lake.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'parted',
          hairColor: '#4A3222',
          clothingStyle: 'sweater',
          clothingColor: '#1B3B2B',
          accessory: 'beard',
          expression: 'warm',
          backgroundTone: '#E9EFE7',
        }),
        'branch_alderwood',
        'verified',
        'Confirmed by Thomas Alderwood.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_miriam',
        'Miriam Alderwood (née Patel)',
        null,
        'female',
        '1965-08-15',
        1965,
        0,
        null,
        null,
        0,
        1,
        'Westminster',
        'Greenfield',
        'Pediatric nurse',
        'SAMPLE DATA: Brings the extended family together every autumn for harvest dinner.',
        JSON.stringify({
          skinTone: '#B57B56',
          hairStyle: 'long',
          hairColor: '#231F20',
          clothingStyle: 'collar',
          clothingColor: '#7A3E48',
          accessory: 'earrings',
          expression: 'warm',
          backgroundTone: '#F5EFE2',
        }),
        'branch_alderwood',
        'verified',
        'Confirmed by Miriam Alderwood.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_nora',
        'Nora Bennett (née Alderwood)',
        null,
        'female',
        '1967-12-03',
        1967,
        0,
        null,
        null,
        0,
        1,
        'Greenfield',
        'Riverbend',
        'Violinist & music teacher',
        'SAMPLE DATA: Plays folk melodies passed down from Grandpa Sam.',
        JSON.stringify({
          skinTone: '#EAC0A2',
          hairStyle: 'wavy',
          hairColor: '#8C3B2B',
          clothingStyle: 'sweater',
          clothingColor: '#4F6D58',
          accessory: 'none',
          expression: 'serene',
          backgroundTone: '#E9EFE7',
        }),
        'branch_alderwood',
        'documented',
        'Family records.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_elena',
        'Elena Alderwood',
        null,
        'female',
        '1994-06-11',
        1994,
        0,
        null,
        null,
        0,
        1,
        'Greenfield',
        'Greenfield',
        'Software developer & family archivist',
        'SAMPLE DATA: Created this digital archive so relatives near and far can preserve our stories together.',
        JSON.stringify({
          skinTone: '#D49E7A',
          hairStyle: 'curly',
          hairColor: '#231F20',
          clothingStyle: 'sweater',
          clothingColor: '#1B3B2B',
          accessory: 'glasses',
          expression: 'warm',
          backgroundTone: '#E9EFE7',
        }),
        'branch_alderwood',
        'verified',
        'Self-registered administrator profile.',
        'family',
        1,
        ts,
        ts,
      ],
      [
        'person_daniel',
        'Daniel Alderwood',
        'Dan',
        'male',
        '1997-02-28',
        1997,
        0,
        null,
        null,
        0,
        1,
        'Greenfield',
        'Lakeside',
        'Environmental scientist',
        'SAMPLE DATA: Studies watershed conservation and loves digitizing old family slides.',
        JSON.stringify({
          skinTone: '#D49E7A',
          hairStyle: 'short',
          hairColor: '#231F20',
          clothingStyle: 'jacket',
          clothingColor: '#8B5E3C',
          accessory: 'none',
          expression: 'proud',
          backgroundTone: '#F5EFE2',
        }),
        'branch_alderwood',
        'verified',
        'Confirmed by Daniel Alderwood.',
        'family',
        1,
        ts,
        ts,
      ],
    ];

    for (const row of samplePersons) {
      await tx.execute(insertPersonSql, row);
    }

    const insertRelSql = `
      INSERT INTO relationships (
        id, person_a_id, person_b_id, relationship_type, direction,
        parent_role, spouse_status, notes, confidence_level, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `;

    const sampleRels: unknown[][] = [
      ['rel_sam_han', 'person_hannah', 'person_samuel', 'spouse', 'bidirectional', null, 'married', 'Sample marriage', 'oral_history', ts, ts],
      ['rel_geo_mar', 'person_george', 'person_mary', 'spouse', 'bidirectional', null, 'married', 'Sample marriage', 'verified', ts, ts],
      ['rel_sam_art', 'person_samuel', 'person_arthur', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'oral_history', ts, ts],
      ['rel_han_art', 'person_hannah', 'person_arthur', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'oral_history', ts, ts],
      ['rel_geo_cla', 'person_george', 'person_clara', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'verified', ts, ts],
      ['rel_mar_cla', 'person_mary', 'person_clara', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'verified', ts, ts],
      ['rel_geo_eve', 'person_george', 'person_evelyn', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'documented', ts, ts],
      ['rel_mar_eve', 'person_mary', 'person_evelyn', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'documented', ts, ts],
      ['rel_art_cla', 'person_arthur', 'person_clara', 'spouse', 'bidirectional', null, 'married', 'Married 1960 in Harborview (Sample)', 'verified', ts, ts],
      ['rel_art_tho', 'person_arthur', 'person_thomas', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'verified', ts, ts],
      ['rel_cla_tho', 'person_clara', 'person_thomas', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'verified', ts, ts],
      ['rel_art_nor', 'person_arthur', 'person_nora', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'documented', ts, ts],
      ['rel_cla_nor', 'person_clara', 'person_nora', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'documented', ts, ts],
      ['rel_mir_tho', 'person_miriam', 'person_thomas', 'spouse', 'bidirectional', null, 'married', null, 'verified', ts, ts],
      ['rel_tho_ele', 'person_thomas', 'person_elena', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'verified', ts, ts],
      ['rel_mir_ele', 'person_miriam', 'person_elena', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'verified', ts, ts],
      ['rel_tho_dan', 'person_thomas', 'person_daniel', 'parent_child', 'a_is_parent_of_b', 'father', null, null, 'verified', ts, ts],
      ['rel_mir_dan', 'person_miriam', 'person_daniel', 'parent_child', 'a_is_parent_of_b', 'mother', null, null, 'verified', ts, ts],
    ];

    for (const rel of sampleRels) {
      await tx.execute(insertRelSql, rel);
    }

    const insertStorySql = `
      INSERT INTO family_stories (
        id, title, content, category, fact_type, person_id, branch_id,
        generation_label, event_year, photo_id, author_id, author_name, status, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'user_admin_sample', ?, 'approved', 1, ?, ?)
    `;

    await tx.execute(insertStorySql, [
      'story_walnut_tree',
      'The Walnut Tree Behind the Stone Cottage (SAMPLE STORY)',
      'According to Arthur, Samuel planted a single walnut sapling behind the Meadowbrook cottage the autumn Arthur was born. For decades, family gatherings ended with grandchildren sitting under its shade shelling walnuts while Samuel told stories of his youth.',
      'oral_history',
      'oral_recollection',
      'person_samuel',
      'branch_alderwood',
      'Generation 1',
      1932,
      'Arthur Alderwood (recorded 1988)',
      ts,
      ts,
    ]);

    await tx.execute(insertStorySql, [
      'story_recipe_notebook',
      'Mary Brooks’ Handwritten Recipe Notebook (SAMPLE STORY)',
      'Mary Brooks kept a linen-bound notebook filled with lemon tart recipes, pressed wildflowers, and dates of family birthdays from 1930 to 1989. The notebook is preserved in Harborview and helps confirm several birthdates in the Brooks branch.',
      'historical_account',
      'documented_fact',
      'person_mary',
      'branch_brooks',
      'Generation 1',
      1945,
      'Clara Alderwood',
      ts,
      ts,
    ]);

    await tx.execute(insertStorySql, [
      'story_harvest_dinner',
      'The Autumn Harvest Dinner Tradition (SAMPLE STORY)',
      'Every October since 1998, branches from Greenfield, Riverbend, and Lakeside gather for a potluck dinner where everyone shares one memory from the past year and adds a new page to the family guestbook.',
      'tradition',
      'oral_recollection',
      'person_miriam',
      'branch_alderwood',
      'Generation 3',
      1998,
      'Elena Alderwood',
      ts,
      ts,
    ]);

    const samplePayload = {
      person: {
        fullName: 'Lucas Bennett',
        otherNames: 'Luke',
        gender: 'male',
        birthDate: '1999',
        birthYear: 1999,
        birthDateApprox: false,
        isLiving: true,
        birthplace: 'Riverbend',
        residence: 'Riverbend',
        occupation: 'Graphic designer',
        biography: 'SAMPLE PENDING SUBMISSION: Nora Bennett’s son who enjoys photography.',
        branchId: 'branch_alderwood',
        confidenceLevel: 'unverified',
      },
      relationships: [
        {
          type: 'parent_child',
          existingPersonId: 'person_nora',
          newPersonRole: 'child',
          parentRole: 'mother',
        },
      ],
      story: {
        title: 'First Violin Recital in Riverbend (SAMPLE)',
        content: 'Lucas remembers accompanying his mother Nora on piano during holiday concerts.',
        category: 'milestone',
        factType: 'oral_recollection',
      },
    };

    await tx.execute(
      `INSERT INTO submissions (
        id, submission_type, target_person_id, submitted_by_user_id,
        contributor_name, contributor_email, contributor_relation,
        payload_json, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at
      ) VALUES (?, 'new_person', NULL, 'user_contrib_sample', ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?, ?)`,
      [
        'sub_sample_lucas',
        'Daniel Alderwood (Sample Contributor)',
        'daniel@samplefamily.org',
        'Cousin',
        JSON.stringify(samplePayload),
        ts,
        ts,
      ]
    );

    await tx.execute(
      `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
       VALUES (?, ?, 'submitted', 'user_contrib_sample', 'Daniel Alderwood (Sample Contributor)', 'Sample pending submission for administrator review demonstration.', ?)`,
      ['ah_sample_1', 'sub_sample_lucas', ts]
    );

    await tx.execute(
      `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
       VALUES (?, 'user_admin_sample', 'System Seed', 'seed_sample', 'system', NULL, 'Initialized sample demonstration family archive (12 sample relatives, 2 branches, 3 stories).', ?)`,
      ['act_sample_1', ts]
    );
  });

  return { seeded: true };
}
