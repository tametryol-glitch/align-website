/**
 * Birth details typed BEFORE an account exists (/auth/start), held in the
 * browser until onboarding can write them to the new profile.
 */
const KEY = 'align_pending_birth';

export interface PendingBirth {
  birth_date: string;
  birth_location: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export function savePendingBirth(data: PendingBirth): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getPendingBirth(): PendingBirth | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PendingBirth) : null;
  } catch {
    return null;
  }
}

export function clearPendingBirth(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing to clear
  }
}
