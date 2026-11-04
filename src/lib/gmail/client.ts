import type { gmail_v1 } from 'googleapis';
import {
  createGmailClient,
  getGmailClientForUser as getGmailClientForResolvedUser,
} from '@/lib/google/workspace';

type GmailListMessage = {
  id: string;
  threadId?: string | null;
};

type GmailMessageDetails = {
  id?: string | null;
  threadId?: string | null;
  payload?: any;
  snippet?: string | null;
  [key: string]: any;
};

export const getGmailClient = (accessToken: string) => {
  return createGmailClient(accessToken);
};

/**
 * Creates a Google Gmail client by resolving the access token from Firebase for a given user.
 */
export const getGmailClientForUser = async (userId: string) => {
  return getGmailClientForResolvedUser(userId);
};

export interface GmailMessageSummary {
  id: string;
  snippet: string;
  sender: string;
  date: Date;
  subject: string;
}

export const listMessages = async (
  gmail: gmail_v1.Gmail,
  query: string,
  maxResults = 100,
): Promise<GmailListMessage[]> => {
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults,
  });
  const messages = res.data.messages || [];
  return messages
    .filter((message): message is { id: string; threadId?: string | null } => Boolean(message?.id))
    .map((message) => ({
      id: message.id,
      threadId: message.threadId ?? null,
    }));
};

export const getMessageDetails = async (
  gmail: gmail_v1.Gmail,
  id: string,
  format: 'full' | 'metadata' | 'minimal' = 'full',
): Promise<GmailMessageDetails> => {
  const res = await gmail.users.messages.get({
    userId: 'me',
    id,
    format,
  });
  return res.data as GmailMessageDetails;
};

export const getThreadDetails = async (
  gmail: gmail_v1.Gmail,
  threadId: string,
  format: 'full' | 'metadata' | 'minimal' = 'full',
): Promise<any> => {
  const res = await gmail.users.threads.get({
    userId: 'me',
    id: threadId,
    format,
  });
  return res.data as any;
};
