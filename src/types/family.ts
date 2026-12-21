export type UserRole = 'admin' | 'contributor' | 'viewer';

export type ConfidenceLevel =
  | 'verified'
  | 'documented'
  | 'oral_history'
  | 'unverified'
  | 'unknown';

export type VisibilityLevel = 'family' | 'restricted' | 'private';
export type GenderOption = 'male' | 'female' | 'other' | 'unknown';

export interface AvatarConfig {
  skinTone: string;
  hairStyle: 'short' | 'wavy' | 'long' | 'curly' | 'bun' | 'bald' | 'parted' | 'hijab';
  hairColor: string;
  clothingStyle: 'collar' | 'sweater' | 'vest' | 'traditional' | 'jacket';
  clothingColor: string;
  accessory: 'none' | 'glasses' | 'round_glasses' | 'beard' | 'mustache' | 'earrings' | 'hat';
  expression: 'warm' | 'gentle' | 'proud' | 'serene';
  backgroundTone: string;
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
  branchId: string | null;
  branchName: string | null;
  branchColor: string | null;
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
  relationship_type: 'parent_child' | 'spouse' | 'sibling';
  direction: 'a_is_parent_of_b' | 'bidirectional';
  parent_role: 'father' | 'mother' | 'parent' | null;
  spouse_status: string | null;
  notes: string | null;
  confidence_level: ConfidenceLevel;
  is_sample: number;
}

export interface BranchDTO {
  id: string;
  name: string;
  description: string | null;
  root_person_id: string | null;
  color: string;
  is_sample: number;
  memberCount: number;
}

export interface PersonRelatives {
  parents: Array<{ personId: string; role: 'father' | 'mother' | 'parent'; confidenceLevel: ConfidenceLevel }>;
  children: Array<{ personId: string; confidenceLevel: ConfidenceLevel }>;
  spouses: Array<{ personId: string; status: string | null; confidenceLevel: ConfidenceLevel }>;
  siblings: Array<{ personId: string; derivedFromSharedParent: boolean; confidenceLevel: ConfidenceLevel }>;
}

export interface LineageResult {
  focusPersonId: string;
  ancestorIds: string[];
  descendantIds: string[];
  highlightedRelationshipIds: string[];
  breadcrumbPaths: Array<Array<{ id: string; fullName: string; generation: number }>>;
}

export interface GenerationalSummaryItem {
  generation: number;
  label: string;
  totalMembers: number;
  documentedCount: number;
  oralHistoryCount: number;
  incompleteCount: number;
  livingCount: number;
  earliestBirthYear: number | null;
  latestBirthYear: number | null;
  dominantConfidence: 'documented' | 'oral_history' | 'incomplete';
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  linkedPersonId: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface StoryItem {
  id: string;
  title: string;
  content: string;
  category: string;
  fact_type: 'documented_fact' | 'oral_recollection';
  person_id: string | null;
  person_name?: string | null;
  branch_id: string | null;
  branch_name?: string | null;
  branch_color?: string | null;
  generation_label: string | null;
  event_year: number | null;
  author_name: string | null;
  is_sample: number;
  created_at: string;
}
