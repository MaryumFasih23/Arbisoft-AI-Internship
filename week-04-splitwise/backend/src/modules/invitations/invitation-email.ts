import { env } from '../../config/env';
import { sendEmail } from '../../lib/mailer';

interface Details {
  groupName: string;
  inviterName: string;
  token: string;
}

export const sendInvitationEmail = (to: string, { groupName, inviterName, token }: Details) =>
  sendEmail({
    to,
    subject: `Invitation to join ${groupName}`,
    text: `${inviterName} invited you to the group "${groupName}" on Shared Expenses.

Accept or decline the invitation:
${env.APP_URL}/invitations#token=${token}

Use an account with this email address. The invitation expires in 7 days.`,
  });
