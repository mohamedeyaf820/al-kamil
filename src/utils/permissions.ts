import type { Community, CommunityRole, JuzAssignment } from '../types/kamil';

export function isCommunityAdmin(community: Community, userId: string | null): boolean {
  if (!userId) return false;
  if (community.createdByUserId === userId) return true;
  return Array.isArray(community.adminUserIds) && community.adminUserIds.includes(userId);
}

export function getUserRole(community: Community, userId: string | null): CommunityRole {
  return isCommunityAdmin(community, userId) ? 'admin' : 'guest';
}

export function canClaimFreeJuz(assignment: JuzAssignment, userId: string | null): boolean {
  return !!userId && assignment.userId === null;
}

/**
 * Validation lock rules:
 * - Only the owner of a juz can mark it as read/completed.
 * - Once validated, NO other guest can uncheck, release, or reassign it.
 * - An admin can manage unassigned/in-progress juz, and can only undo another user's
 *   validation explicitly via the protected Admin unlock action inside the detail drawer.
 */
export function canValidateJuz(
  assignment: JuzAssignment,
  userId: string | null,
  isAdmin: boolean
): boolean {
  if (!userId || !assignment.userId) return false;
  if (assignment.completed) return false;
  return assignment.userId === userId || isAdmin;
}

export function canUncheckJuzDirect(
  assignment: JuzAssignment,
  userId: string | null
): boolean {
  if (!userId || !assignment.userId || !assignment.completed) return false;
  return assignment.userId === userId;
}

export function canAdminUndoValidation(
  assignment: JuzAssignment,
  userId: string | null,
  isAdmin: boolean
): boolean {
  if (!userId || !isAdmin || !assignment.userId || !assignment.completed) return false;
  return assignment.userId !== userId;
}

export function canReleaseJuz(
  assignment: JuzAssignment,
  userId: string | null,
  isAdmin: boolean
): boolean {
  if (!userId || !assignment.userId) return false;
  // Validated juz are strictly protected from release by others (only owner can release or admin must undo first)
  if (assignment.completed) return assignment.userId === userId;
  return assignment.userId === userId || isAdmin;
}

export function canEditJuzNote(
  assignment: JuzAssignment,
  userId: string | null,
  isAdmin: boolean
): boolean {
  if (!userId || !assignment.userId) return false;
  return assignment.userId === userId || isAdmin;
}

export function canReassignJuz(
  assignment: JuzAssignment,
  isAdmin: boolean
): boolean {
  if (!isAdmin) return false;
  // Prevent silent reassignment of an already-validated juz
  return !assignment.completed;
}
