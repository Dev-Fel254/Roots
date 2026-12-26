-- Phase 2 Migration (SQLite): Families, Branch Lifecycle, Households, Branch Memberships,
-- Secure Token Invitations, Coordinator Role, and Corroborated Confidence Level.
-- Preserves all existing users, sessions, persons, relationships, stories, photos, and submissions.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO families (id, name, slug, description, created_by, created_at, updated_at)
VALUES (
  'family_default',
  COALESCE((SELECT value FROM app_settings WHERE key = 'family_title'), 'Our Family Archive'),
  'default-family',
  COALESCE((SELECT value FROM app_settings WHERE key = 'about_story'), 'Shared extended family archive.'),
  NULL,
  COALESCE((SELECT updated_at FROM app_settings WHERE key = 'family_title'), datetime('now')),
  datetime('now')
);

-- Recreate users to allow 'coordinator' role and add family_id while keeping all rows
CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'coordinator', 'contributor', 'viewer')) DEFAULT 'contributor',
  family_id TEXT REFERENCES families(id) ON DELETE SET NULL,
  linked_person_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO users_new (id, email, display_name, password_hash, role, family_id, linked_person_id, is_active, created_at, updated_at)
SELECT id, email, display_name, password_hash, role, 'family_default', linked_person_id, is_active, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

-- Extend family_branches with family_id, status ('active' | 'archived' | 'disabled'), and primary coordinator
ALTER TABLE family_branches ADD COLUMN family_id TEXT DEFAULT 'family_default';
ALTER TABLE family_branches ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE family_branches ADD COLUMN coordinator_user_id TEXT;

UPDATE family_branches SET family_id = 'family_default' WHERE family_id IS NULL;

-- Nuclear households within branches
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL DEFAULT 'family_default' REFERENCES families(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  lead_person_id TEXT REFERENCES persons(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK(status IN ('active', 'archived')) DEFAULT 'active',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_households_branch ON households(branch_id);
CREATE INDEX IF NOT EXISTS idx_households_family ON households(family_id);

-- Branch & household memberships (supports multiple coordinators/contributors per branch)
CREATE TABLE IF NOT EXISTS branch_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL DEFAULT 'family_default' REFERENCES families(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES family_branches(id) ON DELETE CASCADE,
  household_id TEXT REFERENCES households(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK(role IN ('coordinator', 'contributor', 'viewer')) DEFAULT 'contributor',
  can_invite INTEGER NOT NULL DEFAULT 0,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_bm_user ON branch_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_bm_branch ON branch_memberships(branch_id);

-- Recreate invitations with secure token_hash, branch/household scope, coordinator role, and revocation
CREATE TABLE invitations_new (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE,
  token_hash TEXT UNIQUE,
  email TEXT,
  label TEXT,
  role TEXT NOT NULL CHECK(role IN ('admin', 'coordinator', 'contributor', 'viewer')) DEFAULT 'contributor',
  family_id TEXT NOT NULL DEFAULT 'family_default' REFERENCES families(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL,
  household_id TEXT REFERENCES households(id) ON DELETE SET NULL,
  can_invite INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  expires_at TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses_count INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO invitations_new (
  id, code, token_hash, email, label, role, family_id, branch_id, household_id,
  can_invite, created_by, used_by, expires_at, max_uses, uses_count,
  revoked_at, revoked_by, accepted_at, note, created_at
)
SELECT
  id, code, NULL, email, note, role, 'family_default', NULL, NULL,
  0, created_by, used_by, expires_at, max_uses, uses_count,
  NULL, NULL, NULL, note, created_at
FROM invitations;

DROP TABLE invitations;
ALTER TABLE invitations_new RENAME TO invitations;

CREATE INDEX IF NOT EXISTS idx_invitations_token_hash ON invitations(token_hash);
CREATE INDEX IF NOT EXISTS idx_invitations_branch ON invitations(branch_id);

-- Recreate persons to allow 'corroborated' confidence_level and add family_id + household_id
CREATE TABLE persons_new (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  other_names TEXT,
  gender TEXT CHECK(gender IN ('male', 'female', 'other', 'unknown') OR gender IS NULL),
  birth_date TEXT,
  birth_year INTEGER,
  birth_date_approx INTEGER NOT NULL DEFAULT 0,
  death_date TEXT,
  death_year INTEGER,
  death_date_approx INTEGER NOT NULL DEFAULT 0,
  is_living INTEGER NOT NULL DEFAULT 1,
  birthplace TEXT,
  residence TEXT,
  occupation TEXT,
  biography TEXT,
  photo_id TEXT REFERENCES photographs(id) ON DELETE SET NULL,
  avatar_config TEXT NOT NULL DEFAULT '{}',
  family_id TEXT DEFAULT 'family_default' REFERENCES families(id) ON DELETE SET NULL,
  branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL,
  household_id TEXT REFERENCES households(id) ON DELETE SET NULL,
  confidence_level TEXT NOT NULL CHECK(confidence_level IN ('verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown')) DEFAULT 'unverified',
  confidence_source TEXT,
  visibility TEXT NOT NULL CHECK(visibility IN ('family', 'restricted', 'private')) DEFAULT 'family',
  hide_exact_birth_for_living INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO persons_new (
  id, full_name, other_names, gender, birth_date, birth_year, birth_date_approx,
  death_date, death_year, death_date_approx, is_living, birthplace, residence,
  occupation, biography, photo_id, avatar_config, family_id, branch_id, household_id,
  confidence_level, confidence_source, visibility, hide_exact_birth_for_living,
  is_sample, created_by, created_at, updated_at
)
SELECT
  id, full_name, other_names, gender, birth_date, birth_year, birth_date_approx,
  death_date, death_year, death_date_approx, is_living, birthplace, residence,
  occupation, biography, photo_id, avatar_config, 'family_default', branch_id, NULL,
  confidence_level, confidence_source, visibility, hide_exact_birth_for_living,
  is_sample, created_by, created_at, updated_at
FROM persons;

DROP TABLE persons;
ALTER TABLE persons_new RENAME TO persons;

CREATE INDEX IF NOT EXISTS idx_persons_name ON persons(full_name);
CREATE INDEX IF NOT EXISTS idx_persons_branch ON persons(branch_id);
CREATE INDEX IF NOT EXISTS idx_persons_household ON persons(household_id);
CREATE INDEX IF NOT EXISTS idx_persons_sample ON persons(is_sample);

-- Recreate relationships to allow 'corroborated' confidence_level
CREATE TABLE relationships_new (
  id TEXT PRIMARY KEY,
  person_a_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  person_b_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK(relationship_type IN ('parent_child', 'spouse', 'sibling')),
  direction TEXT NOT NULL CHECK(direction IN ('a_is_parent_of_b', 'bidirectional')),
  parent_role TEXT CHECK(parent_role IN ('father', 'mother', 'parent') OR parent_role IS NULL),
  spouse_status TEXT CHECK(spouse_status IN ('married', 'former', 'partner', 'widowed') OR spouse_status IS NULL),
  notes TEXT,
  confidence_level TEXT NOT NULL CHECK(confidence_level IN ('verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown')) DEFAULT 'unverified',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(person_a_id != person_b_id),
  UNIQUE(person_a_id, person_b_id, relationship_type)
);

INSERT INTO relationships_new
SELECT * FROM relationships;

DROP TABLE relationships;
ALTER TABLE relationships_new RENAME TO relationships;

CREATE INDEX IF NOT EXISTS idx_rel_person_a ON relationships(person_a_id);
CREATE INDEX IF NOT EXISTS idx_rel_person_b ON relationships(person_b_id);
CREATE INDEX IF NOT EXISTS idx_rel_type ON relationships(relationship_type);

-- Extend submissions with family_id, branch_id, household_id, and duplicate_candidates_json
ALTER TABLE submissions ADD COLUMN family_id TEXT DEFAULT 'family_default';
ALTER TABLE submissions ADD COLUMN branch_id TEXT;
ALTER TABLE submissions ADD COLUMN household_id TEXT;
ALTER TABLE submissions ADD COLUMN duplicate_candidates_json TEXT;

CREATE INDEX IF NOT EXISTS idx_submissions_branch ON submissions(branch_id);

-- Extend activity_logs for branch-level audit trail
ALTER TABLE activity_logs ADD COLUMN family_id TEXT DEFAULT 'family_default';
ALTER TABLE activity_logs ADD COLUMN branch_id TEXT;
CREATE INDEX IF NOT EXISTS idx_activity_branch ON activity_logs(branch_id);
