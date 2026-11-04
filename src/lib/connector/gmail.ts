import { getGmailClient, getMessageDetails, listMessages } from '@/lib/gmail/client';

export async function searchGmail(accessToken: string, query: string, maxResults: number) {
  const gmail = getGmailClient(accessToken);
  const messages = await listMessages(gmail, query, maxResults);
  return { messages };
}

export async function getGmailMessage(accessToken: string, messageId: string) {
  const gmail = getGmailClient(accessToken);
  return getMessageDetails(gmail, messageId, 'full');
}

export async function getGmailAttachment(accessToken: string, messageId: string, attachmentId: string) {
  const gmail = getGmailClient(accessToken);
  const res = await gmail.users.messages.attachments.get({
    userId: 'me',
    messageId,
    id: attachmentId,
  });
  return {
    message_id: messageId,
    attachment_id: attachmentId,
    data: res.data.data ?? '',
    size: res.data.size ?? 0,
  };
}
