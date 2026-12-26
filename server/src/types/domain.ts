export type UserRole = 'admin' | 'coordinator' | 'contributor' | 'viewer';

export type ConfidenceLevel =
  | 'verified'
  | 'documented'
  | 'corroborated'
  | 'oral_history'
  | 'unverified'
  | 'unknown';

export type VisibilityLevel = 'family' | 'restricted' | 'private';

export type GenderOption = 'male' | 'female' | 'other' | 'unknown';

export type RelationshipType = 'parent_child' | 'spouse' | 'sibling';
export type ParentRole = 'father' | 'mother' | 'parent';
export type SpouseStatus = 'married' | 'former' | 'partner' | 'widowed';

export type SubmissionType =
  | 'new_person'
  | 'edit_person'
  | 'add_relationship'
  | 'new_story'
  | 'upload_photo';

export type SubmissionStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'clarification_requested';

export type StoryCategory =
  | 'biography'
  | 'historical_account'
  | 'oral_history'
  | 'family_event'
  | 'milestone'
  | 'tradition'
  | 'early_generation';

export type StoryFactType = 'documented_fact' | 'oral_recollection';

export interface AvatarConfig {
  skinTone: string;
  hairStyle:
    | 'short'
    | 'wavy'
    | 'long'
    | 'curly'
    | 'bun'
    | 'bald'
    | 'parted'
    | 'hijab';
  hairColor: string;
  clothingStyle: 'collar' | 'sweater' | 'vest' | 'traditional' | 'jacket';
  clothingColor: string;
  accessory: 'none' | 'glasses' | 'round_glasses' | 'beard' | 'mustache' | 'earrings' | 'hat';
  expression: 'warm' | 'gentle' | 'proud' | 'serene';
  backgroundTone: string;
}

export interface PersonRecord {
  id: string;
  full_name: string;
  other_names: string | null;
  gender: GenderOption | null;
  birth_date: string | null;
  birth_year: number | null;
  birth_date_approx: number;
  death_date: string | null;
  death_year: number | null;
  death_date_approx: number;
  is_living: number;
  birthplace: string | null;
  residence: string | null;
  occupation: string | null;
  biography: string | null;
  photo_id: string | null;
  avatar_config: string;
  family_id?: string | null;
  branch_id: string | null;
  household_id?: string | null;
  confidence_level: ConfidenceLevel;
  confidence_source: string | null;
  visibility: VisibilityLevel;
  hide_exact_birth_for_living: number;
  is_sample: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonDTO {
  id: string;
  fullName: string;
  otherNames: string | null;
  gender: GenderOption | null;
  birthDate: string | null;
  birthYear: number | null;
  birthDateApprox: boolean;
  deathDate: string | null;
  deathYear: number | null;
  deathDateApprox: boolean;
  isLiving: boolean;
  birthplace: string | null;
  residence: string | null;
  occupation: string | null;
  biography: string | null;
  photoId: string | null;
  photoUrl: string | null;
  thumbUrl: string | null;
  avatarConfig: AvatarConfig;
  familyId?: string | null;
  branchId: string | null;
  branchName: string | null;
  branchColor: string | null;
  householdId?: string | null;
  householdName?: string | null;
  confidenceLevel: ConfidenceLevel;
  confidenceSource: string | null;
  visibility: VisibilityLevel;
  hideExactBirthForLiving: boolean;
  isSample: boolean;
  generation: number;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipRecord {
  id: string;
  person_a_id: string;
  person_b_id: string;
  relationship_type: RelationshipType;
  direction: 'a_is_parent_of_b' | 'bidirectional';
  parent_role: ParentRole | null;
  spouse_status: SpouseStatus | null;
  notes: string | null;
  confidence_level: ConfidenceLevel;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

export interface BranchRecord {
  id: string;
  family_id?: string | null;
  name: string;
  description: string | null;
  root_person_id: string | null;
  color: string;
  status?: 'active' | 'archived' | 'disabled';
  coordinator_user_id?: string | null;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

export interface HouseholdRecord {
  id: string;
  family_id: string;
  branch_id: string | null;
  name: string;
  description: string | null;
  lead_person_id: string | null;
  status: 'active' | 'archived';
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BranchMembershipDTO {
  id: string;
  userId: string;
  familyId: string;
  branchId: string;
  branchName: string;
  branchColor: string;
  branchStatus: 'active' | 'archived' | 'disabled';
  householdId: string | null;
  householdName: string | null;
  role: 'coordinator' | 'contributor' | 'viewer';
  canInvite: boolean;
}

export interface StoryRecord {
  id: string;
  title: string;
  content: string;
  category: StoryCategory;
  fact_type: StoryFactType;
  person_id: string | null;
  branch_id: string | null;
  generation_label: string | null;
  event_year: number | null;
  photo_id: string | null;
  author_id: string | null;
  author_name: string | null;
  status: 'pending' | 'approved' | 'declined';
  is_sample: number;
  created_at: string;
  updated_at: string;
}

export interface UserRecord {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: UserRole;
  family_id?: string | null;
  linked_person_id: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  familyId?: string | null;
  linkedPersonId: string | null;
  branchMemberships?: BranchMembershipDTO[];
  isActive: boolean;
  createdAt: string;
}
