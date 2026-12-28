import type { createApp } from '../src/app';
import { actAs } from './client';
import { addMember, createGroup, createUser } from './factories';

// A group with an owner, one member and somebody outside of it.
export async function createTeam(app: ReturnType<typeof createApp>) {
  const [owner, member, outsider] = await Promise.all([
    createUser({ displayName: 'Owner' }),
    createUser({ displayName: 'Member' }),
    createUser({ displayName: 'Outsider' }),
  ]);
  const { group, owner: ownerMember } = await createGroup(owner.id);
  const membership = await addMember(group.id, member.id);
  const [asOwner, asMember, asOutsider] = await Promise.all(
    [owner, member, outsider].map(({ id }) => actAs(app, id)),
  );
  return {
    owner,
    member,
    outsider,
    ownerMember,
    membership,
    path: `/groups/${group.id}`,
    groupId: group.id,
    asOwner: asOwner!,
    asMember: asMember!,
    asOutsider: asOutsider!,
  };
}

export type Team = Awaited<ReturnType<typeof createTeam>>;
