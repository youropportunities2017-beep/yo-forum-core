// Pure policy for the YO Community alpha. Callers must resolve the actor
// from verified server-side authentication, never from request JSON.
export type SpaceKind = 'chat' | 'topic_chat' | 'channel';
export type SpaceStatus = 'draft' | 'published' | 'archived';
export type Actor = { uid: number; gid: number; banned: boolean };
export type Space = { id: number; kind: SpaceKind; status: SpaceStatus; visibility: 'public' | 'private' };
export type Grant = { uid: number; spaceId: number; canModerate: boolean; canPublish: boolean };
export type Action = 'read' | 'createSpace' | 'configureSpace' | 'assignRole' | 'publish' | 'moderate';
export function permits(action: Action, actor: Actor | null, space: Space | null, grant: Grant | null = null): boolean {
  if (actor?.banned || actor?.gid === 7) return false;
  const authenticated = actor !== null && Number.isSafeInteger(actor.uid) && actor.uid > 0;
  const admin = authenticated && actor.gid === 1;
  if (action === 'read') return space !== null && space.status === 'published' && space.visibility === 'public';
  if (action === 'createSpace') return admin;
  if (!space || !authenticated) return false;
  if (action === 'configureSpace' || action === 'assignRole') return admin;
  if (space.status === 'archived') return false;
  if (admin) return action === 'publish' || action === 'moderate';
  // Alpha: member posting disabled, even for existing upstream user groups.
  // Explicit scoped grants apply only to active upstream moderator groups.
  if (![2, 4, 5].includes(actor.gid)) return false;
  if (!grant || grant.uid !== actor.uid || grant.spaceId !== space.id) return false;
  if (action === 'moderate') return grant.canModerate === true;
  if (action === 'publish') return grant.canPublish === true && space.kind === 'channel';
  return false;
}
