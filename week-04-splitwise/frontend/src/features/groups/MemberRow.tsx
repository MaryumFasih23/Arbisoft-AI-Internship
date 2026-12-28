import type { ReactNode } from 'react';
import { Tag } from '../../components/Tag';
import { formatDate } from '../../lib/format';
import type { Member } from './groups-api';

export function MemberRow({ member, children }: { member: Member; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-medium wrap-anywhere">
          {member.displayName}
          {member.isYou && ' (you)'}
        </p>
        <p className="text-muted text-sm wrap-anywhere">
          {member.email ?? `Joined ${formatDate(member.joinedAt)}`}
        </p>
      </div>
      {member.isOwner && <Tag tone="highlight">Owner</Tag>}
      {children}
    </div>
  );
}
