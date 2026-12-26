-- Phase 2 Migration (PostgreSQL): Families, Branch Lifecycle, Households, Branch Memberships,
-- Secure Token Invitations, Coordinator Role, and Corroborated Confidence Level.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO families (id, name, slug, description, created_by, created_at, updated_at)
VALUES (
  'family_default',
  COALESCE((SELECT value FROM app_settings WHERE key = 'family_title'), 'Our Family Archive'),
  'default-family',
  COALESCE((SELECT value FROM app_settings WHERE key = 'about_story'), 'Shared extended family archive.'),
  NULL,
  COALESCE((SELECT updated_at FROM app_settings WHERE key = 'family_title'), NOW()::text),
  NOW()::text
)
ON CONFLICT (id) DO NOTHING;

-- Expand users.role CHECK constraint and add family_id
ALTER TABLE users ADD COLUMN IF NOT EXISTS family_id TEXT REFERENCES families(id) ON DELETE SET NULL;
UPDATE users SET family_id = 'family_default' WHERE family_id IS NULL;

DO $$
DECLARE c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'users'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%role%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c_name);
  END IF;
END $$;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'coordinator', 'contributor', 'viewer'));

-- Extend family_branches
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS family_id TEXT DEFAULT 'family_default';
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE family_branches ADD COLUMN IF NOT EXISTS coordinator_user_id TEXT;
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

-- Branch & household memberships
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

-- Extend invitations
ALTER TABLE invitations ALTER COLUMN code DROP NOT NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS token_hash TEXT UNIQUE;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS label TEXT;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS family_id TEXT NOT NULL DEFAULT 'family_default';
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS household_id TEXT REFERENCES households(id) ON DELETE SET NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS can_invite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS revoked_at TEXT;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS accepted_at TEXT;

DO $$
DECLARE c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'invitations'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%role%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE invitations DROP CONSTRAINT %I', c_name);
  END IF;
END $$;
ALTER TABLE invitations ADD CONSTRAINT invitations_role_check CHECK (role IN ('admin', 'coordinator', 'contributor', 'viewer'));

CREATE INDEX IF NOT EXISTS idx_invitations_token_hash ON invitations(token_hash);
CREATE INDEX IF NOT EXISTS idx_invitations_branch ON invitations(branch_id);

-- Extend persons
ALTER TABLE persons ADD COLUMN IF NOT EXISTS family_id TEXT DEFAULT 'family_default';
ALTER TABLE persons ADD COLUMN IF NOT EXISTS household_id TEXT REFERENCES households(id) ON DELETE SET NULL;
UPDATE persons SET family_id = 'family_default' WHERE family_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_persons_household ON persons(household_id);

DO $$
DECLARE c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'persons'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%confidence_level%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE persons DROP CONSTRAINT %I', c_name);
  END IF;
END $$;
ALTER TABLE persons ADD CONSTRAINT persons_confidence_level_check CHECK (confidence_level IN ('verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown'));

-- Extend relationships confidence_level
DO $$
DECLARE c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'relationships'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%confidence_level%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE relationships DROP CONSTRAINT %I', c_name);
  END IF;
END $$;
ALTER TABLE relationships ADD CONSTRAINT relationships_confidence_level_check CHECK (confidence_level IN ('verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown'));

-- Extend submissions
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS family_id TEXT DEFAULT 'family_default';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS household_id TEXT;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS duplicate_candidates_json TEXT;
CREATE INDEX IF NOT EXISTS idx_submissions_branch ON submissions(branch_id);

-- Extend activity_logs
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS family_id TEXT DEFAULT 'family_default';
ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS branch_id TEXT;
CREATE INDEX IF NOT EXISTS idx_activity_branch ON activity_logs(branch_id);
