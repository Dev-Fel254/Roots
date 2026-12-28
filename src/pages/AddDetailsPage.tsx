import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HeartHandshake,
  Lock,
  LogIn,
  Search,
  Send,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { AvatarCustomizer } from '../components/AvatarCustomizer';
import {
  InteractiveTutorialModal,
  TutorialLaunchBanner,
  type TutorialTrack,
} from '../components/InteractiveTutorials';
import { MiniPhotoEditor } from '../components/MiniPhotoEditor';
import { DEFAULT_AVATAR_CONFIG, ProfilePortrait } from '../components/PersonAvatar';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { apiFetch } from '../lib/api';
import { clearAllGuidedDrafts, getGuidedDraftStorageKey } from '../lib/draftStorage';
import {
  getKinshipProfile,
  getParents,
  getRelationshipCandidates,
  parseBirthYearFromInput,
  type AnchorRelationChoice,
} from '../lib/relationshipFilters';
import type {
  AvatarConfig,
  BranchDTO,
  HouseholdDTO,
  PersonDTO,
  RelationshipRecord,
} from '../types/family';

interface DuplicateMatchItem {
  personId: string;
  fullName: string;
  otherNames: string | null;
  birthYear: number | null;
  branchName: string | null;
  matchLevel: 'high' | 'medium';
  reasons: string[];
}

type RelationChoice = AnchorRelationChoice;

interface DraftState {
  recordMode: 'new' | 'edit' | 'relative';
  targetPersonId: string;
  anchorPersonId: string;
  anchorRelation: RelationChoice;
  fullName: string;
  otherNames: string;
  gender: 'male' | 'female' | 'other' | 'unknown' | '';
  birthDate: string;
  birthDateApprox: boolean;
  isLiving: boolean;
  deathDate: string;
  birthplace: string;
  residence: string;
  occupation: string;
  biography: string;
  branchId: string;
  householdId: string;
  fatherId: string;
  motherId: string;
  spouseId: string;
  siblingIds: string[];
  childIds: string[];
  photoId: string | null;
  photoUrl: string | null;
  avatarConfig: AvatarConfig;
  storyTitle: string;
  storyContent: string;
  contributorName: string;
  contributorEmail: string;
  contributorRelation: string;
  familyAccessCode: string;
}

const INITIAL_DRAFT: DraftState = {
  recordMode: 'new',
  targetPersonId: '',
  anchorPersonId: '',
  anchorRelation: 'mother',
  fullName: '',
  otherNames: '',
  gender: '',
  birthDate: '',
  birthDateApprox: false,
  isLiving: true,
  deathDate: '',
  birthplace: '',
  residence: '',
  occupation: '',
  biography: '',
  branchId: '',
  householdId: '',
  fatherId: '',
  motherId: '',
  spouseId: '',
  siblingIds: [],
  childIds: [],
  photoId: null,
  photoUrl: null,
  avatarConfig: { ...DEFAULT_AVATAR_CONFIG },
  storyTitle: '',
  storyContent: '',
  contributorName: '',
  contributorEmail: '',
  contributorRelation: 'Self',
  familyAccessCode: '',
};

const STEPS = [
  'Welcome',
  'Existing Record',
  'Personal Details',
  'Family Links',
  'Photo or Avatar',
  'Your Story',
  'Review',
  'Sent',
];

export function AddDetailsPage() {
  const { user } = useAuth();
  const { t } = usePreferences();
  const [searchParams] = useSearchParams();

  const [persons, setPersons] = useState<PersonDTO[]>([]);
  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [branches, setBranches] = useState<BranchDTO[]>([]);
  const [households, setHouseholds] = useState<HouseholdDTO[]>([]);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [step, setStep] = useState(0);
  const [personSubStep, setPersonSubStep] = useState(0);
  const [searchFilter, setSearchFilter] = useState('');
  const [mediaTab, setMediaTab] = useState<'photo' | 'avatar'>('photo');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialTrack, setTutorialTrack] = useState<TutorialTrack>('personal');
  const [extendedSide, setExtendedSide] = useState<'paternal' | 'maternal'>('paternal');
  const [extendedConnectorId, setExtendedConnectorId] = useState('');
  const [includeMarriedSpouses, setIncludeMarriedSpouses] = useState(false);
  const [draftOwnerKey, setDraftOwnerKey] = useState<string>(() =>
    getGuidedDraftStorageKey(user?.id)
  );

  const [draft, setDraft] = useState<DraftState>(() => {
    try {
      window.localStorage.removeItem('rb_guided_submission_draft_v1');
      const key = getGuidedDraftStorageKey(user?.id);
      const saved = window.localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DraftState>;
        // Never restore an abandoned "edit" session across page loads: avoids silently overwriting someone else
        if (parsed.recordMode !== 'edit' && !parsed.targetPersonId) {
          return { ...INITIAL_DRAFT, ...parsed };
        }
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_DRAFT;
  });

  // Load existing people, relationships, branches & households for pickers
  useEffect(() => {
    apiFetch<{
      persons: PersonDTO[];
      relationships: RelationshipRecord[];
      branches: BranchDTO[];
      households?: HouseholdDTO[];
    }>('/api/family/tree')
      .then((data) => {
        setPersons(data.persons);
        setRelationships(data.relationships || []);
        setBranches(data.branches.filter((b) => !b.status || b.status === 'active'));
        setHouseholds(data.households || []);
      })
      .catch(() => {
        // non-fatal, user can still draft
      });
  }, []);

  // Reset form cleanly if the signed-in user identity changes, then pre-fill contributor & branch metadata
  useEffect(() => {
    const nextKey = getGuidedDraftStorageKey(user?.id);
    if (nextKey !== draftOwnerKey) {
      setDraftOwnerKey(nextKey);
      let loaded: DraftState = { ...INITIAL_DRAFT };
      try {
        const saved = window.localStorage.getItem(nextKey);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<DraftState>;
          if (parsed.recordMode !== 'edit' && !parsed.targetPersonId) {
            loaded = { ...INITIAL_DRAFT, ...parsed };
          }
        }
      } catch {
        // ignore storage errors
      }
      if (user) {
        const primaryMembership = user.branchMemberships?.[0];
        loaded = {
          ...loaded,
          contributorName: loaded.contributorName || user.displayName,
          contributorEmail:
            loaded.contributorEmail || (user.email.endsWith('.local') ? '' : user.email),
          branchId: loaded.branchId || primaryMembership?.branchId || '',
          householdId: loaded.householdId || primaryMembership?.householdId || '',
        };
      }
      setDraft(loaded);
      return;
    }

    if (user) {
      const primaryMembership = user.branchMemberships?.[0];
      setDraft((d) => ({
        ...d,
        contributorName: d.contributorName || user.displayName,
        contributorEmail:
          d.contributorEmail || (user.email.endsWith('.local') ? '' : user.email),
        branchId: d.branchId || primaryMembership?.branchId || '',
        householdId: d.householdId || primaryMembership?.householdId || '',
      }));
    }
  }, [user, draftOwnerKey]);

  // Handle URL parameters (?mode=edit&personId=..., ?mode=relative&anchorId=..., ?branchId=..., ?intent=...)
  useEffect(() => {
    const mode = searchParams.get('mode');
    const personId = searchParams.get('personId');
    const anchorId = searchParams.get('anchorId');
    const paramBranchId = searchParams.get('branchId');
    const paramHouseholdId = searchParams.get('householdId');
    const intent = searchParams.get('intent');

    // Starting a new branch/household/intent link MUST start from a blank person draft (never inherit stale edits)
    if (intent && mode !== 'edit' && mode !== 'relative') {
      const primaryMembership = user?.branchMemberships?.[0];
      setDraft({
        ...INITIAL_DRAFT,
        recordMode: 'new',
        targetPersonId: '',
        anchorPersonId: '',
        contributorName: user?.displayName || '',
        contributorEmail:
          user && !user.email.endsWith('.local') ? user.email : '',
        branchId: paramBranchId || primaryMembership?.branchId || '',
        householdId: paramHouseholdId || primaryMembership?.householdId || '',
      });
      setStep(2);
      setPersonSubStep(0);
      return;
    }

    if (paramBranchId || paramHouseholdId) {
      setDraft((d) => ({
        ...d,
        // Changing target branch clears any stale edit target from another branch
        ...(d.recordMode === 'edit' ? { recordMode: 'new' as const, targetPersonId: '', fullName: '', otherNames: '' } : {}),
        branchId: paramBranchId || d.branchId,
        householdId: paramHouseholdId || d.householdId,
      }));
    }

    if (mode === 'edit' && personId && persons.length > 0) {
      const existing = persons.find((p) => p.id === personId);
      if (existing) {
        setDraft((d) => ({
          ...d,
          recordMode: 'edit',
          targetPersonId: existing.id,
          anchorPersonId: '',
          fullName: existing.fullName,
          otherNames: existing.otherNames || '',
          gender: existing.gender || '',
          birthDate: existing.birthDate || (existing.birthYear ? String(existing.birthYear) : ''),
          birthDateApprox: existing.birthDateApprox,
          isLiving: existing.isLiving,
          deathDate: existing.deathDate || (existing.deathYear ? String(existing.deathYear) : ''),
          birthplace: existing.birthplace || '',
          residence: existing.residence || '',
          occupation: existing.occupation || '',
          biography: existing.biography || '',
          branchId: existing.branchId || d.branchId || '',
          householdId: existing.householdId || d.householdId || '',
          photoId: existing.photoId,
          photoUrl: existing.photoUrl,
          avatarConfig: existing.avatarConfig || DEFAULT_AVATAR_CONFIG,
        }));
        setStep(2);
        setPersonSubStep(0);
      }
    } else if (mode === 'relative' && anchorId) {
      setDraft((d) => ({
        ...INITIAL_DRAFT,
        recordMode: 'relative',
        anchorPersonId: anchorId,
        targetPersonId: '',
        contributorName: d.contributorName || user?.displayName || '',
        contributorEmail: d.contributorEmail || (user && !user.email.endsWith('.local') ? user.email : ''),
        branchId: paramBranchId || d.branchId,
        householdId: paramHouseholdId || d.householdId,
      }));
      setStep(1);
    }
  }, [searchParams, persons, user]);

  // Live duplicate check while adding a new person
  useEffect(() => {
    if (draft.recordMode === 'edit' || draft.fullName.trim().length < 3 || step !== 2) {
      setDuplicateMatches([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<{ matches: DuplicateMatchItem[] }>('/api/family/check-duplicates', {
        method: 'POST',
        body: JSON.stringify({
          fullName: draft.fullName.trim(),
          otherNames: draft.otherNames.trim() || null,
          birthDate: draft.birthDate.trim() || null,
          birthplace: draft.birthplace.trim() || null,
        }),
      })
        .then((res) => setDuplicateMatches(res.matches || []))
        .catch(() => setDuplicateMatches([]));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft.fullName, draft.otherNames, draft.birthDate, draft.birthplace, draft.recordMode, step]);

  // Persist non-edit draft automatically per signed-in user so unsaved work isn't lost or leaked
  useEffect(() => {
    if (step < 7 && draft.recordMode !== 'edit') {
      localStorage.setItem(draftOwnerKey, JSON.stringify(draft));
    }
  }, [draft, step, draftOwnerKey]);

  const filteredPersons = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const scopedBranchIds =
      user && user.role !== 'admin' && user.branchMemberships?.length
        ? new Set(user.branchMemberships.map((m) => m.branchId))
        : null;
    const branchEligible = scopedBranchIds
      ? persons.filter((p) => !p.branchId || scopedBranchIds.has(p.branchId))
      : persons;
    if (!q) return branchEligible;
    return branchEligible.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.otherNames && p.otherNames.toLowerCase().includes(q)) ||
        (p.residence && p.residence.toLowerCase().includes(q))
    );
  }, [persons, searchFilter, user]);

  const anchorPerson = persons.find((p) => p.id === draft.anchorPersonId);
  const urlMode = searchParams.get('mode');
  const isProtectedUrlMode = urlMode === 'edit' || urlMode === 'relative';
  const protectedActionRequiresSignIn =
    !user &&
    (isProtectedUrlMode || draft.recordMode === 'edit' || draft.recordMode === 'relative');

  const anchorKin = useMemo(
    () => (draft.anchorPersonId ? getKinshipProfile(draft.anchorPersonId, relationships) : null),
    [draft.anchorPersonId, relationships]
  );

  const anchorParents = useMemo(
    () => (draft.anchorPersonId ? getParents(draft.anchorPersonId, relationships) : []),
    [draft.anchorPersonId, relationships]
  );

  const relationshipCandidates = useMemo(() => {
    return getRelationshipCandidates({
      persons,
      relationships,
      recordMode: draft.recordMode,
      targetPersonId: draft.targetPersonId || undefined,
      anchorPersonId: draft.anchorPersonId || undefined,
      anchorRelation: draft.anchorRelation,
      subjectBirthYear: parseBirthYearFromInput(draft.birthDate),
      subjectGender: draft.gender,
      selectedFatherId: draft.fatherId,
      selectedMotherId: draft.motherId,
      selectedSpouseId: draft.spouseId,
      selectedChildIds: draft.childIds,
      selectedSiblingIds: draft.siblingIds,
      includeAlreadyMarriedSpouses: includeMarriedSpouses,
    });
  }, [
    persons,
    relationships,
    draft.recordMode,
    draft.targetPersonId,
    draft.anchorPersonId,
    draft.anchorRelation,
    draft.birthDate,
    draft.gender,
    draft.fatherId,
    draft.motherId,
    draft.spouseId,
    draft.childIds,
    draft.siblingIds,
    includeMarriedSpouses,
  ]);

  const selectExistingPersonForCorrection = (p: PersonDTO) => {
    setDraft((d) => ({
      ...d,
      recordMode: 'edit',
      targetPersonId: p.id,
      fullName: p.fullName,
      otherNames: p.otherNames || '',
      gender: p.gender || '',
      birthDate: p.birthDate || (p.birthYear ? String(p.birthYear) : ''),
      birthDateApprox: p.birthDateApprox,
      isLiving: p.isLiving,
      deathDate: p.deathDate || (p.deathYear ? String(p.deathYear) : ''),
      birthplace: p.birthplace || '',
      residence: p.residence || '',
      occupation: p.occupation || '',
      biography: p.biography || '',
      branchId: p.branchId || '',
      householdId: p.householdId || '',
      photoId: p.photoId,
      photoUrl: p.photoUrl,
      avatarConfig: p.avatarConfig || DEFAULT_AVATAR_CONFIG,
    }));
    setStep(2);
    setPersonSubStep(0);
  };

  const buildProposedRelationships = () => {
    const rels: Array<{
      type: 'parent_child' | 'spouse' | 'sibling';
      existingPersonId: string;
      newPersonRole?: 'parent' | 'child';
      parentRole?: 'father' | 'mother' | 'parent';
    }> = [];

    if (draft.recordMode === 'relative' && draft.anchorPersonId) {
      const sideParent =
        anchorParents.find((ap) =>
          extendedSide === 'paternal'
            ? ap.role === 'father' || persons.find((p) => p.id === ap.personId)?.gender === 'male'
            : ap.role === 'mother' || persons.find((p) => p.id === ap.personId)?.gender === 'female'
        ) || anchorParents[0];

      if (draft.anchorRelation === 'mother' || draft.anchorRelation === 'father') {
        rels.push({
          type: 'parent_child',
          existingPersonId: draft.anchorPersonId,
          newPersonRole: 'parent',
          parentRole: draft.anchorRelation,
        });
      } else if (
        draft.anchorRelation === 'grandfather' ||
        draft.anchorRelation === 'grandmother'
      ) {
        const parentTargetId = extendedConnectorId || sideParent?.personId;
        if (parentTargetId) {
          rels.push({
            type: 'parent_child',
            existingPersonId: parentTargetId,
            newPersonRole: 'parent',
            parentRole: draft.anchorRelation === 'grandfather' ? 'father' : 'mother',
          });
        }
      } else if (draft.anchorRelation === 'uncle' || draft.anchorRelation === 'aunt') {
        const parentTargetId = extendedConnectorId || sideParent?.personId;
        if (parentTargetId) {
          rels.push({ type: 'sibling', existingPersonId: parentTargetId });
          // Also connect to that parent's parents (grandparents) if documented on the tree
          for (const gp of getParents(parentTargetId, relationships)) {
            rels.push({
              type: 'parent_child',
              existingPersonId: gp.personId,
              newPersonRole: 'child',
              parentRole: gp.role || 'parent',
            });
          }
        }
      } else if (draft.anchorRelation === 'cousin') {
        if (extendedConnectorId) {
          const parentPerson = persons.find((p) => p.id === extendedConnectorId);
          rels.push({
            type: 'parent_child',
            existingPersonId: extendedConnectorId,
            newPersonRole: 'child',
            parentRole:
              parentPerson?.gender === 'male'
                ? 'father'
                : parentPerson?.gender === 'female'
                  ? 'mother'
                  : 'parent',
          });
        }
      } else if (draft.anchorRelation === 'grandchild') {
        if (extendedConnectorId) {
          const childParent = persons.find((p) => p.id === extendedConnectorId);
          rels.push({
            type: 'parent_child',
            existingPersonId: extendedConnectorId,
            newPersonRole: 'child',
            parentRole:
              childParent?.gender === 'male'
                ? 'father'
                : childParent?.gender === 'female'
                  ? 'mother'
                  : 'parent',
          });
        }
      } else if (draft.anchorRelation === 'daughter' || draft.anchorRelation === 'son') {
        const anchorGender = anchorPerson?.gender;
        rels.push({
          type: 'parent_child',
          existingPersonId: draft.anchorPersonId,
          newPersonRole: 'child',
          parentRole:
            anchorGender === 'male' ? 'father' : anchorGender === 'female' ? 'mother' : 'parent',
        });
      } else if (draft.anchorRelation === 'spouse') {
        rels.push({ type: 'spouse', existingPersonId: draft.anchorPersonId });
      } else if (draft.anchorRelation === 'sister' || draft.anchorRelation === 'brother') {
        rels.push({ type: 'sibling', existingPersonId: draft.anchorPersonId });
      }
    }

    if (draft.fatherId) {
      rels.push({
        type: 'parent_child',
        existingPersonId: draft.fatherId,
        newPersonRole: 'child',
        parentRole: 'father',
      });
    }
    if (draft.motherId) {
      rels.push({
        type: 'parent_child',
        existingPersonId: draft.motherId,
        newPersonRole: 'child',
        parentRole: 'mother',
      });
    }
    if (draft.spouseId) {
      rels.push({ type: 'spouse', existingPersonId: draft.spouseId });
    }
    for (const sibId of draft.siblingIds) {
      rels.push({ type: 'sibling', existingPersonId: sibId });
    }
    for (const chId of draft.childIds) {
      rels.push({
        type: 'parent_child',
        existingPersonId: chId,
        newPersonRole: 'parent',
        parentRole:
          draft.gender === 'male' ? 'father' : draft.gender === 'female' ? 'mother' : 'parent',
      });
    }

    return rels;
  };

  const handleSubmit = async () => {
    setError(null);
    if (!draft.fullName.trim()) {
      setError('Please enter a full name before sending.');
      setStep(2);
      setPersonSubStep(0);
      return;
    }
    if (!draft.contributorName.trim()) {
      setError('Please tell us your own name so the family administrator knows who sent this.');
      return;
    }
    if (!user && !draft.familyAccessCode.trim()) {
      setError('Please enter your Family Access Code (or sign in) before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const relationships = buildProposedRelationships();
      const res = await apiFetch<{ submission: { id: string } }>('/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
          submissionType: draft.recordMode === 'edit' ? 'edit_person' : 'new_person',
          targetPersonId: draft.recordMode === 'edit' ? draft.targetPersonId : null,
          branchId: draft.branchId || null,
          householdId: draft.householdId || null,
          contributorName: draft.contributorName.trim(),
          contributorEmail: draft.contributorEmail.trim() || null,
          contributorRelation: draft.contributorRelation || 'Family Member',
          familyAccessCode: draft.familyAccessCode.trim(),
          payload: {
            person: {
              fullName: draft.fullName.trim(),
              otherNames: draft.otherNames.trim() || null,
              gender: draft.gender || null,
              birthDate: draft.birthDate.trim() || null,
              birthDateApprox: draft.birthDateApprox,
              isLiving: draft.isLiving,
              deathDate: draft.isLiving ? null : draft.deathDate.trim() || null,
              birthplace: draft.birthplace.trim() || null,
              residence: draft.residence.trim() || null,
              occupation: draft.occupation.trim() || null,
              biography: draft.biography.trim() || null,
              branchId: draft.branchId || null,
              householdId: draft.householdId || null,
              photoId: draft.photoId,
              avatarConfig: draft.avatarConfig,
              confidenceLevel: 'unverified',
            },
            relationships,
            story:
              draft.storyTitle.trim() && draft.storyContent.trim()
                ? {
                    title: draft.storyTitle.trim(),
                    content: draft.storyContent.trim(),
                    category: 'biography',
                    factType: 'oral_recollection',
                  }
                : undefined,
            photoId: draft.photoId,
          },
        }),
      });

      setSubmittedId(res.submission.id);
      clearAllGuidedDrafts();
      setStep(7);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'We could not save your details. Please check your internet connection and try again. Your answers are safely kept on this screen.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartOver = () => {
    clearAllGuidedDrafts();
    const primaryMembership = user?.branchMemberships?.[0];
    setDraft({
      ...INITIAL_DRAFT,
      contributorName: user?.displayName || '',
      contributorEmail: user && !user.email.endsWith('.local') ? user.email : '',
      branchId: searchParams.get('branchId') || primaryMembership?.branchId || '',
      householdId: searchParams.get('householdId') || primaryMembership?.householdId || '',
    });
    setStep(0);
    setPersonSubStep(0);
    setSubmittedId(null);
    setError(null);
  };

  // Guided one-question-at-a-time sub-steps inside Step 2 (Personal Details)
  const personSubQuestions = [
    {
      title:
        draft.recordMode === 'relative'
          ? `What is your ${draft.anchorRelation}'s full name?`
          : 'What is your full name?',
      subtitle: 'You can also add a nickname or maiden name if family members know you by it.',
      render: () => (
        <div className="space-y-4">
          <div>
            <label className="block font-semibold mb-1.5" htmlFor="fullName">
              Full Name *
            </label>
            <input
              id="fullName"
              type="text"
              value={draft.fullName}
              onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
              placeholder="e.g., Clara Brooks"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1.5" htmlFor="otherNames">
              Other names, maiden name, or nickname (optional)
            </label>
            <input
              id="otherNames"
              type="text"
              value={draft.otherNames}
              onChange={(e) => setDraft({ ...draft, otherNames: e.target.value })}
              placeholder="e.g., Aunt Evie, née Hollis"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1.5">Gender (optional)</label>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Male', value: 'male' },
                { label: 'Female', value: 'female' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, gender: opt.value as DraftState['gender'] })
                  }
                  className={`px-4 py-2.5 rounded-xl border font-medium cursor-pointer ${
                    draft.gender === opt.value
                      ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ),
    },
    {
      title: 'When were they born, and are they alive or dead?',
      subtitle: 'Select whether this person is alive or dead. If you only know an approximate birth year—or do not know the date—leave it blank or check approximate.',
      render: () => (
        <div className="space-y-4">
          <div>
            <label className="block font-semibold mb-2">Is this person alive or dead?</label>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setDraft({ ...draft, isLiving: true, deathDate: '' })}
                className={`px-5 py-3 rounded-xl border font-semibold cursor-pointer ${
                  draft.isLiving
                    ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                }`}
              >
                Alive
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, isLiving: false })}
                className={`px-5 py-3 rounded-xl border font-semibold cursor-pointer ${
                  !draft.isLiving
                    ? 'bg-[#5C4033] text-[#FAF6EE] border-[#5C4033]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                }`}
              >
                Dead
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1.5" htmlFor="birthDate">
              Birth Date or Birth Year (optional)
            </label>
            <input
              id="birthDate"
              type="text"
              value={draft.birthDate}
              onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })}
              placeholder="e.g., 1954 or 1954-06-15 (leave blank if unknown)"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
            <label className="inline-flex items-center gap-2 mt-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={draft.birthDateApprox}
                onChange={(e) => setDraft({ ...draft, birthDateApprox: e.target.checked })}
                className="w-4 h-4 accent-[#1B3B2B]"
              />
              This year is approximate (oral family memory)
            </label>
          </div>

          {!draft.isLiving && (
            <div>
              <label className="block font-semibold mb-1.5" htmlFor="deathDate">
                Date or Year of Death (optional)
              </label>
              <input
                id="deathDate"
                type="text"
                value={draft.deathDate}
                onChange={(e) => setDraft({ ...draft, deathDate: e.target.value })}
                placeholder="e.g., 2012 or leave blank if unknown"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
              />
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Where have they lived, and what did they do?',
      subtitle: 'All of these are optional—share whatever you know.',
      render: () => (
        <div className="space-y-4">
          <div>
            <label className="block font-semibold mb-1.5" htmlFor="birthplace">
              Place of Birth (optional)
            </label>
            <input
              id="birthplace"
              type="text"
              value={draft.birthplace}
              onChange={(e) => setDraft({ ...draft, birthplace: e.target.value })}
              placeholder="Town, city, or country"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1.5" htmlFor="residence">
              Current or Previous Residence (optional)
            </label>
            <input
              id="residence"
              type="text"
              value={draft.residence}
              onChange={(e) => setDraft({ ...draft, residence: e.target.value })}
              placeholder="Where they live or lived most of their life"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1.5" htmlFor="occupation">
              Occupation or Calling (optional)
            </label>
            <input
              id="occupation"
              type="text"
              value={draft.occupation}
              onChange={(e) => setDraft({ ...draft, occupation: e.target.value })}
              placeholder="e.g., Teacher, farmer, nurse, engineer"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-base"
            />
          </div>
        </div>
      ),
    },
  ];

  if (protectedActionRequiresSignIn && (isProtectedUrlMode || step >= 2)) {
    const returnTo = `/add-details${
      searchParams.toString() ? `?${searchParams.toString()}` : ''
    }`;
    const isRelativeFlow = urlMode === 'relative' || draft.recordMode === 'relative';
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-7 sm:p-9 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[var(--bg-muted)] flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-[var(--accent-earth)]" />
          </div>
          <h1 className="font-serif-heritage text-3xl font-bold">
            {isRelativeFlow
              ? 'Sign In Required to Add a Connected Relative'
              : 'Sign In Required to Edit Records'}
          </h1>
          <p className="text-[var(--text-secondary)]">
            {isRelativeFlow
              ? 'To prevent unauthorized or accidental changes to existing family members on the tree, please sign in before adding a relative connected to someone.'
              : 'To protect existing family records from accidental changes, please sign in before editing or updating a relative’s details.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to={`/signin?redirect=${encodeURIComponent(returnTo)}`}
              className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              Sign In to Continue
            </Link>
            <button
              type="button"
              onClick={() => {
                setDraft((d) => ({
                  ...d,
                  recordMode: 'new',
                  targetPersonId: '',
                  anchorPersonId: '',
                }));
                setStep(1);
              }}
              className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <TutorialLaunchBanner
        track={
          draft.branchId || user?.branchMemberships?.length
            ? 'cousins'
            : 'personal'
        }
        label={
          draft.branchId || user?.branchMemberships?.length
            ? 'Adding extended-family relatives for your branch?'
            : 'First time updating or adding family details?'
        }
        onOpen={(trk) => {
          setTutorialTrack(trk);
          setTutorialOpen(true);
        }}
      />
      <InteractiveTutorialModal
        open={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        defaultTrack={tutorialTrack}
      />

      {/* Progress Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm font-semibold text-[var(--text-secondary)]">
          <span>
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </span>
          <span>{Math.round(((step + 1) / STEPS.length) * 100)}%</span>
        </div>
        <div className="w-full h-3 rounded-full bg-[var(--bg-muted)] overflow-hidden">
          <div
            className="h-full bg-[#1B3B2B] dark:bg-[#7EB38C] transition-all duration-300"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {draft.recordMode === 'edit' && draft.targetPersonId && step < 7 && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>
            <strong className="text-amber-900 dark:text-amber-200">
              Updating existing record:{' '}
              {persons.find((p) => p.id === draft.targetPersonId)?.fullName || 'Selected relative'}
            </strong>
            <span className="block text-xs text-amber-900/80 dark:text-amber-200/80">
              Intended to add a brand-new person instead? Clear this form first so you don&apos;t overwrite an existing relative.
            </span>
          </div>
          <button
            type="button"
            onClick={handleStartOver}
            className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer"
          >
            Clear &amp; Add New Person
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-4 text-red-800 dark:text-red-200 font-medium"
        >
          {error}
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={`${step}-${personSubStep}`}
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.2 }}
          className="surface-card rounded-3xl p-6 sm:p-8 space-y-6"
        >
          {/* STEP 0: Introduction */}
          {step === 0 && (
            <div className="space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-[var(--bg-muted)] flex items-center justify-center">
                <HeartHandshake className="w-6 h-6 text-[var(--accent-forest)]" />
              </div>
              <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
                Share Your Place in Our Family Story
              </h1>
              <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                We will ask you one simple question at a time. You can skip anything you do not know—it is completely fine to leave dates or places unknown.
              </p>
              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-warm)] p-4 text-sm space-y-1.5">
                <p className="font-semibold">What happens after you send your details?</p>
                <p className="text-[var(--text-secondary)]">
                  Every submission is checked by our family administrator first so nothing gets duplicated or published by mistake.
                </p>
              </div>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="btn-primary px-7 py-3.5 rounded-2xl font-semibold text-base inline-flex items-center gap-2 cursor-pointer"
                >
                  Let’s Begin
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 1: Existing record OR adding relative */}
          {step === 1 && (
            <div className="space-y-5">
              {draft.recordMode === 'relative' && anchorPerson ? (
                <div className="space-y-4">
                  <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                    Who are you adding for {anchorPerson.fullName}?
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    You can add a parent <strong>above</strong> {anchorPerson.fullName.split(' ')[0]}, a brother/sister/spouse <strong>beside</strong> them, or a child <strong>below</strong> them.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { id: 'mother', label: 'Mother (Above)' },
                        { id: 'father', label: 'Father (Above)' },
                        { id: 'grandmother', label: 'Grandmother (2 Above)' },
                        { id: 'grandfather', label: 'Grandfather (2 Above)' },
                        { id: 'daughter', label: 'Daughter (Below)' },
                        { id: 'son', label: 'Son (Below)' },
                        { id: 'grandchild', label: 'Grandchild (2 Below)' },
                        { id: 'sister', label: 'Sister' },
                        { id: 'brother', label: 'Brother' },
                        { id: 'aunt', label: 'Aunty / Aunt' },
                        { id: 'uncle', label: 'Uncle' },
                        { id: 'cousin', label: 'Cousin' },
                        { id: 'spouse', label: 'Spouse / Partner' },
                      ] as const
                    ).map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => {
                          setExtendedConnectorId('');
                          setDraft({
                            ...draft,
                            anchorRelation: rel.id,
                            gender:
                              rel.id === 'mother' ||
                              rel.id === 'grandmother' ||
                              rel.id === 'daughter' ||
                              rel.id === 'sister' ||
                              rel.id === 'aunt'
                                ? 'female'
                                : rel.id === 'father' ||
                                    rel.id === 'grandfather' ||
                                    rel.id === 'son' ||
                                    rel.id === 'brother' ||
                                    rel.id === 'uncle'
                                  ? 'male'
                                  : draft.gender,
                          });
                        }}
                        className={`p-3 rounded-xl border font-semibold text-sm text-center cursor-pointer ${
                          draft.anchorRelation === rel.id
                            ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                        }`}
                      >
                        {rel.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                    Are you already listed on our family tree?
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        clearAllGuidedDrafts();
                        setDraft((d) => ({
                          ...INITIAL_DRAFT,
                          recordMode: 'new',
                          targetPersonId: '',
                          anchorPersonId: '',
                          contributorName: d.contributorName,
                          contributorEmail: d.contributorEmail,
                          branchId: d.branchId,
                          householdId: d.householdId,
                          familyAccessCode: d.familyAccessCode,
                        }));
                        setStep(2);
                        setPersonSubStep(0);
                      }}
                      className="p-4 rounded-2xl border-2 border-[var(--accent-forest)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left space-y-1 cursor-pointer"
                    >
                      <span className="font-bold text-base block">
                        No, I am adding someone new
                      </span>
                      <span className="text-sm text-[var(--text-secondary)]">
                        Add yourself or a relative for the first time.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, recordMode: 'edit' })}
                      className={`p-4 rounded-2xl border-2 text-left space-y-1 cursor-pointer ${
                        draft.recordMode === 'edit'
                          ? 'border-[var(--accent-gold)] bg-[var(--bg-muted)]'
                          : 'border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)]'
                      }`}
                    >
                      <span className="font-bold text-base inline-flex items-center gap-1.5">
                        {!user && <Lock className="w-4 h-4 text-[var(--accent-earth)]" />}
                        Yes, I want to update an existing record
                      </span>
                      <span className="text-sm text-[var(--text-secondary)] block">
                        {user
                          ? 'Search below to select a record and suggest updates.'
                          : 'Sign in required before editing an existing family record.'}
                      </span>
                    </button>
                  </div>

                  {draft.recordMode === 'edit' && !user && (
                    <div className="rounded-2xl border border-[var(--accent-gold)]/60 bg-[var(--bg-canvas)] p-5 space-y-3">
                      <div className="flex items-center gap-2 font-semibold">
                        <Lock className="w-5 h-5 text-[var(--accent-earth)]" />
                        <span>Please sign in to edit an existing record</span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        Anyone with the link can add a new submission for review, but editing existing records requires signing in first.
                      </p>
                      <Link
                        to={`/signin?redirect=${encodeURIComponent('/add-details?mode=edit')}`}
                        className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm"
                      >
                        <LogIn className="w-4 h-4" />
                        Sign In to Edit Records
                      </Link>
                    </div>
                  )}

                  {draft.recordMode === 'edit' && user && (
                    <div className="space-y-3 pt-2">
                      <div className="relative">
                        <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={searchFilter}
                          onChange={(e) => setSearchFilter(e.target.value)}
                          placeholder="Type a name to find the existing record..."
                          className="w-full pl-10 pr-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-2">
                        {filteredPersons.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => selectExistingPersonForCorrection(p)}
                            className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3">
                              <ProfilePortrait
                                fullName={p.fullName}
                                photoUrl={p.photoUrl}
                                thumbUrl={p.thumbUrl}
                                avatarConfig={p.avatarConfig}
                                size={42}
                              />
                              <div>
                                <p className="font-semibold">{p.fullName}</p>
                                <p className="text-xs text-[var(--text-secondary)]">
                                  {p.birthYear ? `b. ${p.birthYear}` : 'Year unknown'}
                                  {p.residence ? ` • ${p.residence}` : ''}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-semibold text-[var(--accent-forest)]">
                              Select →
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                {draft.recordMode !== 'edit' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStep(2);
                      setPersonSubStep(0);
                    }}
                    className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Personal Information (One question at a time) */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Question {personSubStep + 1} of {personSubQuestions.length}
              </div>
              <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                {personSubQuestions[personSubStep].title}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {personSubQuestions[personSubStep].subtitle}
              </p>

              {personSubQuestions[personSubStep].render()}

              {duplicateMatches.length > 0 && draft.recordMode !== 'edit' && (
                <div className="rounded-2xl border border-amber-400 bg-amber-50 dark:bg-amber-950/35 dark:border-amber-700 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 font-semibold text-sm text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Is this person already on our family tree?</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    We found similar existing records. To avoid creating duplicates, please check if you meant one of these relatives:
                  </p>
                  <div className="space-y-2">
                    {duplicateMatches.map((m) => (
                      <div
                        key={m.personId}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-warm)] text-xs"
                      >
                        <div>
                          <strong className="text-sm">{m.fullName}</strong>
                          {m.birthYear ? ` (b. ${m.birthYear})` : ''}
                          {m.branchName ? ` • ${m.branchName}` : ''}
                          <span className="block text-[var(--text-secondary)]">
                            {m.reasons.join(' • ')}
                          </span>
                        </div>
                        {user && (
                          <button
                            type="button"
                            onClick={() => {
                              const existing = persons.find((x) => x.id === m.personId);
                              if (existing) selectExistingPersonForCorrection(existing);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#1B3B2B] text-[#FAF6EE] font-semibold cursor-pointer"
                          >
                            Update This Record Instead
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (personSubStep > 0) setPersonSubStep((s) => s - 1);
                    else setStep(1);
                  }}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    if (personSubStep === 0 && !draft.fullName.trim()) {
                      setError('Please enter a full name to continue.');
                      return;
                    }
                    if (personSubStep < personSubQuestions.length - 1) {
                      setPersonSubStep((s) => s + 1);
                    } else {
                      setStep(3);
                    }
                  }}
                  className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Flexible Bidirectional Family Relationships */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-[var(--accent-forest)]">
                <Users className="w-6 h-6" />
                <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                  How are they connected to the family?
                </h2>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Connect parents, a spouse, brothers/sisters, or children already on our tree. Leave any connection as “Unknown / Not listed yet” if needed.
              </p>

              {!user ? (
                <div className="rounded-2xl border border-[var(--accent-gold)]/60 bg-[var(--bg-canvas)] p-5 space-y-3">
                  <div className="flex items-center gap-2 font-semibold">
                    <Lock className="w-5 h-5 text-[var(--accent-earth)]" />
                    <span>Sign in required to link to existing relatives</span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">
                    To protect the family tree from accidental links, please sign in if you want to connect this profile to existing parents, spouses, siblings, or children. Otherwise, click Continue to submit your own details on their own.
                  </p>
                  <Link
                    to={`/signin?redirect=${encodeURIComponent('/add-details')}`}
                    className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm"
                  >
                    <LogIn className="w-4 h-4" />
                    Sign In to Link Relatives
                  </Link>
                </div>
              ) : (
                <>
                  {draft.recordMode === 'relative' && anchorPerson && (
                    <div className="rounded-2xl bg-[var(--bg-muted)] p-4 border border-[var(--border-warm)] text-sm space-y-3">
                      <p className="font-medium">
                        Primary connection: <strong>{draft.fullName || 'New person'}</strong> will be linked as{' '}
                        <strong>{anchorPerson.fullName}</strong>’s <strong>{draft.anchorRelation}</strong>.
                      </p>

                      {(draft.anchorRelation === 'grandfather' ||
                        draft.anchorRelation === 'grandmother' ||
                        draft.anchorRelation === 'uncle' ||
                        draft.anchorRelation === 'aunt') && (
                        <div className="space-y-2 pt-1">
                          <span className="block font-semibold text-xs uppercase tracking-wide text-[var(--text-secondary)]">
                            Which parent&apos;s side is this?
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setExtendedSide('paternal');
                                setExtendedConnectorId('');
                              }}
                              className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                                extendedSide === 'paternal'
                                  ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-warm)]'
                              }`}
                            >
                              Father&apos;s Side (Paternal)
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExtendedSide('maternal');
                                setExtendedConnectorId('');
                              }}
                              className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                                extendedSide === 'maternal'
                                  ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-warm)]'
                              }`}
                            >
                              Mother&apos;s Side (Maternal)
                            </button>
                          </div>
                          {anchorParents.length > 0 ? (
                            <div>
                              <label className="block text-xs font-semibold mb-1">
                                Connecting through parent:
                              </label>
                              <select
                                value={extendedConnectorId}
                                onChange={(e) => setExtendedConnectorId(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] text-sm"
                              >
                                <option value="">
                                  Auto-select ({extendedSide === 'paternal' ? "Father's side" : "Mother's side"})
                                </option>
                                {anchorParents.map((ap) => {
                                  const parentObj = persons.find((x) => x.id === ap.personId);
                                  return (
                                    <option key={ap.personId} value={ap.personId}>
                                      {parentObj?.fullName} ({ap.role || 'parent'})
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          ) : (
                            <p className="text-xs text-amber-800 dark:text-amber-200">
                              Note: {anchorPerson.fullName.split(' ')[0]}&apos;s parents are not added yet—add their mother or father afterwards, or connect via Father/Mother pickers below.
                            </p>
                          )}
                        </div>
                      )}

                      {draft.anchorRelation === 'cousin' && (
                        <div className="space-y-1.5 pt-1">
                          <label className="block font-semibold text-xs uppercase tracking-wide text-[var(--text-secondary)]">
                            Who is this cousin&apos;s parent (Aunt or Uncle)?
                          </label>
                          <select
                            value={extendedConnectorId}
                            onChange={(e) => setExtendedConnectorId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] text-sm"
                          >
                            <option value="">Select Aunt or Uncle (or use Father/Mother below)...</option>
                            {persons
                              .filter((p) => anchorKin?.auntsUncles.has(p.id))
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.fullName}
                                </option>
                              ))}
                          </select>
                          {persons.filter((p) => anchorKin?.auntsUncles.has(p.id)).length === 0 && (
                            <p className="text-xs text-[var(--text-secondary)]">
                              You can pick this cousin&apos;s mother or father directly in the Father / Mother fields below.
                            </p>
                          )}
                        </div>
                      )}

                      {draft.anchorRelation === 'grandchild' && (
                        <div className="space-y-1.5 pt-1">
                          <label className="block font-semibold text-xs uppercase tracking-wide text-[var(--text-secondary)]">
                            Which son or daughter is this grandchild&apos;s parent?
                          </label>
                          <select
                            value={extendedConnectorId}
                            onChange={(e) => setExtendedConnectorId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] text-sm"
                          >
                            <option value="">Select son or daughter...</option>
                            {persons
                              .filter((p) => anchorKin?.children.has(p.id))
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.fullName}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-sm mb-1.5">Father (optional)</label>
                      <select
                        value={draft.fatherId}
                        onChange={(e) => setDraft({ ...draft, fatherId: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">Unknown or not listed yet</option>
                        {relationshipCandidates.fathers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} {p.birthYear ? `(b. ${p.birthYear})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-sm mb-1.5">Mother (optional)</label>
                      <select
                        value={draft.motherId}
                        onChange={(e) => setDraft({ ...draft, motherId: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">Unknown or not listed yet</option>
                        {relationshipCandidates.mothers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} {p.birthYear ? `(b. ${p.birthYear})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-sm mb-1.5">
                        Spouse / Partner (optional)
                      </label>
                      <select
                        value={draft.spouseId}
                        onChange={(e) => setDraft({ ...draft, spouseId: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">None / Not listed yet</option>
                        {relationshipCandidates.spouses.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                      </select>
                      <label className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeMarriedSpouses}
                          onChange={(e) => setIncludeMarriedSpouses(e.target.checked)}
                        />
                        Show relatives who already have a spouse recorded (for remarriages)
                      </label>
                    </div>

                    <div>
                      <label className="block font-semibold text-sm mb-1.5">
                        Family Branch (optional)
                      </label>
                      <select
                        value={draft.branchId}
                        onChange={(e) =>
                          setDraft({ ...draft, branchId: e.target.value, householdId: '' })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">Not sure / Choose later</option>
                        {branches
                          .filter((b) => {
                            if (!user || user.role === 'admin' || !user.branchMemberships?.length) {
                              return true;
                            }
                            return user.branchMemberships.some((m) => m.branchId === b.id);
                          })
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    {households.filter((h) => !draft.branchId || h.branch_id === draft.branchId)
                      .length > 0 && (
                      <div>
                        <label className="block font-semibold text-sm mb-1.5">
                          Nuclear Household (optional)
                        </label>
                        <select
                          value={draft.householdId}
                          onChange={(e) => setDraft({ ...draft, householdId: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                        >
                          <option value="">General branch / Not specified</option>
                          {households
                            .filter((h) => !draft.branchId || h.branch_id === draft.branchId)
                            .map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-sm mb-1.5">
                        Add a Child Below Them (optional)
                      </label>
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value && !draft.childIds.includes(e.target.value)) {
                            setDraft({ ...draft, childIds: [...draft.childIds, e.target.value] });
                          }
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">Select an existing person who is their child...</option>
                        {relationshipCandidates.children.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {draft.childIds.map((cid) => {
                          const p = persons.find((x) => x.id === cid);
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  childIds: draft.childIds.filter((id) => id !== cid),
                                })
                              }
                              className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-muted)] border border-[var(--border-warm)]"
                            >
                              {p?.fullName} ×
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-sm mb-1.5">
                        Identify Brothers or Sisters (optional)
                      </label>
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value && !draft.siblingIds.includes(e.target.value)) {
                            setDraft({
                              ...draft,
                              siblingIds: [...draft.siblingIds, e.target.value],
                            });
                          }
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      >
                        <option value="">Select an existing brother or sister...</option>
                        {relationshipCandidates.siblings.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {draft.siblingIds.map((sid) => {
                          const p = persons.find((x) => x.id === sid);
                          return (
                            <button
                              key={sid}
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  siblingIds: draft.siblingIds.filter((id) => id !== sid),
                                })
                              }
                              className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-muted)] border border-[var(--border-warm)]"
                            >
                              {p?.fullName} ×
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep(2);
                    setPersonSubStep(personSubQuestions.length - 1);
                  }}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Photo Upload OR Cartoon Avatar */}
          {step === 4 && (
            <div className="space-y-5">
              <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                Add a Photograph or Illustrated Portrait
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Upload a real photo, build a friendly illustrated avatar, or skip this step for later.
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMediaTab('photo')}
                  className={`px-4 py-2 rounded-xl font-semibold text-sm border cursor-pointer ${
                    mediaTab === 'photo'
                      ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                  }`}
                >
                  Upload a Photo
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('avatar')}
                  className={`px-4 py-2 rounded-xl font-semibold text-sm border cursor-pointer ${
                    mediaTab === 'avatar'
                      ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                  }`}
                >
                  Choose Illustrated Avatar
                </button>
              </div>

              {mediaTab === 'photo' ? (
                <MiniPhotoEditor
                  existingPhotoUrl={draft.photoUrl}
                  onSaved={(photo) =>
                    setDraft((d) => ({
                      ...d,
                      photoId: photo.photoId,
                      photoUrl: photo.profileUrl,
                    }))
                  }
                  onRemoved={() =>
                    setDraft((d) => ({ ...d, photoId: null, photoUrl: null }))
                  }
                />
              ) : (
                <AvatarCustomizer
                  value={draft.avatarConfig}
                  onChange={(avatarConfig) => setDraft({ ...draft, avatarConfig })}
                />
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  {draft.photoId ? 'Continue' : 'Continue / Skip Photo'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: Optional Personal Story */}
          {step === 5 && (
            <div className="space-y-4">
              <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                Share a Short Story or Memory (Optional)
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Prompts to inspire you: Where did you grow up? What is a memory you cherish? What would you like future generations to know?
              </p>

              <div>
                <label className="block font-semibold text-sm mb-1.5" htmlFor="biography">
                  Short Biography / Life Summary
                </label>
                <textarea
                  id="biography"
                  rows={3}
                  value={draft.biography}
                  onChange={(e) => setDraft({ ...draft, biography: e.target.value })}
                  placeholder="A few sentences about their life, hobbies, or personality..."
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-sm mb-1.5" htmlFor="storyTitle">
                  Story Title (optional)
                </label>
                <input
                  id="storyTitle"
                  type="text"
                  value={draft.storyTitle}
                  onChange={(e) => setDraft({ ...draft, storyTitle: e.target.value })}
                  placeholder="e.g., Summers at the Walnut Orchard"
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-sm mb-1.5" htmlFor="storyContent">
                  Story Details (optional)
                </label>
                <textarea
                  id="storyContent"
                  rows={4}
                  value={draft.storyContent}
                  onChange={(e) => setDraft({ ...draft, storyContent: e.target.value })}
                  placeholder="Write your memory here, or leave blank to skip..."
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                />
              </div>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(6)}
                  className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  Review Everything
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: Review Summary */}
          {step === 6 && (
            <div className="space-y-5">
              <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                Review Your Details Before Sending
              </h2>

              <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-4">
                  <ProfilePortrait
                    fullName={draft.fullName || 'Preview'}
                    photoUrl={draft.photoUrl}
                    avatarConfig={draft.avatarConfig}
                    size={72}
                    preferThumb={false}
                  />
                  <div>
                    <h3 className="font-serif-heritage text-2xl font-bold">{draft.fullName}</h3>
                    {draft.otherNames && (
                      <p className="text-sm text-[var(--text-secondary)]">
                        Also known as: {draft.otherNames}
                      </p>
                    )}
                    <p className="text-sm text-[var(--text-secondary)]">
                      {draft.isLiving ? 'Alive' : 'Dead'}
                      {draft.birthDate ? ` • Born: ${draft.birthDate}` : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm pt-2 border-t border-[var(--border-warm)]">
                  <div>
                    <strong>Birthplace:</strong> {draft.birthplace || 'Not specified'}
                  </div>
                  <div>
                    <strong>Residence:</strong> {draft.residence || 'Not specified'}
                  </div>
                  <div>
                    <strong>Occupation:</strong> {draft.occupation || 'Not specified'}
                  </div>
                  <div>
                    <strong>Connections:</strong> {buildProposedRelationships().length} linked
                  </div>
                </div>
              </div>

              {/* Contributor Identity & Family Code */}
              <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-muted)]/50 p-4 space-y-3">
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[var(--accent-forest)]" />
                  Who is sending this information?
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">Your Name *</label>
                    <input
                      type="text"
                      value={draft.contributorName}
                      onChange={(e) => setDraft({ ...draft, contributorName: e.target.value })}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Your Email (optional, for status updates)
                    </label>
                    <input
                      type="email"
                      value={draft.contributorEmail}
                      onChange={(e) => setDraft({ ...draft, contributorEmail: e.target.value })}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)]"
                    />
                  </div>
                </div>

                {!user && (
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Family Access Code *
                    </label>
                    <input
                      type="text"
                      value={draft.familyAccessCode}
                      onChange={(e) => setDraft({ ...draft, familyAccessCode: e.target.value })}
                      placeholder="Enter the shared family code (sample: ROOTS-FAMILY-2026)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)]"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-3 rounded-xl border border-[var(--border-warm)] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Make Corrections
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmit()}
                  className="btn-primary px-8 py-4 rounded-2xl font-bold text-base inline-flex items-center gap-2.5 shadow-md cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-5 h-5" />
                  {submitting ? 'Sending...' : t('submit')}
                </button>
              </div>
            </div>
          )}

          {/* STEP 7: Confirmation */}
          {step === 7 && (
            <div className="text-center py-6 space-y-5">
              <CheckCircle2 className="w-16 h-16 text-emerald-600 mx-auto" />
              <h2 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
                Thank You for Contributing!
              </h2>
              <p className="text-base text-[var(--text-secondary)] max-w-lg mx-auto">
                Your submission has been sent for family administrator review. Once approved, it will appear on the family tree for everyone to enjoy.
              </p>
              {submittedId && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Reference ID: <code className="px-2 py-0.5 rounded bg-[var(--bg-muted)]">{submittedId}</code>
                </p>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  to="/tree"
                  className="btn-primary px-6 py-3 rounded-xl font-semibold inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  View Family Tree
                </Link>
                {user?.role === 'admin' && (
                  <Link
                    to="/admin"
                    className="px-6 py-3 rounded-xl border border-[var(--accent-gold)] font-semibold"
                  >
                    Open Review Queue
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleStartOver}
                  className="px-6 py-3 rounded-xl border border-[var(--border-warm)] font-semibold cursor-pointer"
                >
                  Add Another Relative
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
