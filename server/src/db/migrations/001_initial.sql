-- Roots & Branches initial SQLite schema
-- Designed for relational integrity and straightforward future migration to PostgreSQL.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'contributor', 'viewer')) DEFAULT 'contributor',
  linked_person_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  email TEXT,
  role TEXT NOT NULL CHECK(role IN ('admin', 'contributor', 'viewer')) DEFAULT 'contributor',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  expires_at TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses_count INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS family_branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  root_person_id TEXT,
  color TEXT NOT NULL DEFAULT '#2D5A3F',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photographs (
  id TEXT PRIMARY KEY,
  person_id TEXT,
  original_filename TEXT NOT NULL,
  original_path TEXT NOT NULL,
  profile_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  caption TEXT,
  year_taken INTEGER,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'declined')) DEFAULT 'pending',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS persons (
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
  branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL,
  confidence_level TEXT NOT NULL CHECK(confidence_level IN ('verified', 'documented', 'oral_history', 'unverified', 'unknown')) DEFAULT 'unverified',
  confidence_source TEXT,
  visibility TEXT NOT NULL CHECK(visibility IN ('family', 'restricted', 'private')) DEFAULT 'family',
  hide_exact_birth_for_living INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_persons_name ON persons(full_name);
CREATE INDEX IF NOT EXISTS idx_persons_branch ON persons(branch_id);
CREATE INDEX IF NOT EXISTS idx_persons_sample ON persons(is_sample);

CREATE TABLE IF NOT EXISTS relationships (
  id TEXT PRIMARY KEY,
  person_a_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  person_b_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK(relationship_type IN ('parent_child', 'spouse', 'sibling')),
  direction TEXT NOT NULL CHECK(direction IN ('a_is_parent_of_b', 'bidirectional')),
  parent_role TEXT CHECK(parent_role IN ('father', 'mother', 'parent') OR parent_role IS NULL),
  spouse_status TEXT CHECK(spouse_status IN ('married', 'former', 'partner', 'widowed') OR spouse_status IS NULL),
  notes TEXT,
  confidence_level TEXT NOT NULL CHECK(confidence_level IN ('verified', 'documented', 'oral_history', 'unverified', 'unknown')) DEFAULT 'unverified',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(person_a_id != person_b_id),
  UNIQUE(person_a_id, person_b_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_rel_person_a ON relationships(person_a_id);
CREATE INDEX IF NOT EXISTS idx_rel_person_b ON relationships(person_b_id);
CREATE INDEX IF NOT EXISTS idx_rel_type ON relationships(relationship_type);

CREATE TABLE IF NOT EXISTS family_stories (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('biography', 'historical_account', 'oral_history', 'family_event', 'milestone', 'tradition', 'early_generation')) DEFAULT 'oral_history',
  fact_type TEXT NOT NULL CHECK(fact_type IN ('documented_fact', 'oral_recollection')) DEFAULT 'oral_recollection',
  person_id TEXT REFERENCES persons(id) ON DELETE SET NULL,
  branch_id TEXT REFERENCES family_branches(id) ON DELETE SET NULL,
  generation_label TEXT,
  event_year INTEGER,
  photo_id TEXT REFERENCES photographs(id) ON DELETE SET NULL,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'declined')) DEFAULT 'approved',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stories_person ON family_stories(person_id);
CREATE INDEX IF NOT EXISTS idx_stories_branch ON family_stories(branch_id);
CREATE INDEX IF NOT EXISTS idx_stories_status ON family_stories(status);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  submission_type TEXT NOT NULL CHECK(submission_type IN ('new_person', 'edit_person', 'add_relationship', 'new_story', 'upload_photo')),
  target_person_id TEXT REFERENCES persons(id) ON DELETE SET NULL,
  submitted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  contributor_name TEXT NOT NULL,
  contributor_email TEXT,
  contributor_relation TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'declined', 'clarification_requested')) DEFAULT 'pending',
  admin_note TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(submitted_by_user_id);

CREATE TABLE IF NOT EXISTS submission_changes (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT
);

CREATE INDEX IF NOT EXISTS idx_sub_changes_sub ON submission_changes(submission_id);

CREATE TABLE IF NOT EXISTS approval_history (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK(action IN ('submitted', 'approved', 'declined', 'clarification_requested', 'resubmitted')),
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
