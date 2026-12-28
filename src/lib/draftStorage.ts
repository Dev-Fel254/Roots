const LEGACY_DRAFT_KEY = 'rb_guided_submission_draft_v1';
const DRAFT_PREFIX = 'rb_guided_submission_draft_v2:';

export function getGuidedDraftStorageKey(userId?: string | null): string {
  return `${DRAFT_PREFIX}${userId || 'guest'}`;
}

export function clearAllGuidedDrafts(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_DRAFT_KEY);
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && (key === LEGACY_DRAFT_KEY || key.startsWith(DRAFT_PREFIX))) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
