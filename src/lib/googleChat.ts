import { firebaseProjectId } from './firebase';

const CHAT_API_BASE = 'https://chat.googleapis.com/v1';

export const CHAT_CONSOLE_CONFIG_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${firebaseProjectId}`;

export interface GoogleChatSpace {
  name: string;
  type?: string;
  spaceType?: 'SPACE' | 'GROUP_CHAT' | 'DIRECT_MESSAGE' | string;
  displayName?: string;
  singleUserBotDm?: boolean;
  spaceDetails?: {
    description?: string;
    guidelines?: string;
  };
}

export interface GoogleChatMessage {
  name: string;
  sender?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
  createTime?: string;
  text?: string;
  formattedText?: string;
}

export interface GoogleChatMember {
  name: string;
  state?: string;
  role?: string;
  member?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
}

export class GoogleChatApiError extends Error {
  status: number;
  isAuthError: boolean;
  isAppNotConfigured: boolean;
  isWorkspaceRequired: boolean;

  constructor(
    message: string,
    status: number,
    flags?: {
      isAuthError?: boolean;
      isAppNotConfigured?: boolean;
      isWorkspaceRequired?: boolean;
    }
  ) {
    super(message);
    this.name = 'GoogleChatApiError';
    this.status = status;
    this.isAuthError = Boolean(flags?.isAuthError);
    this.isAppNotConfigured = Boolean(flags?.isAppNotConfigured);
    this.isWorkspaceRequired = Boolean(flags?.isWorkspaceRequired);
  }
}

async function chatFetch<T>(
  path: string,
  accessToken: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${CHAT_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  const rawText = await res.text();
  let json: any = {};
  try {
    json = rawText ? JSON.parse(rawText) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const apiMessage =
      json?.error?.message ||
      rawText ||
      `Google Chat API request failed (${res.status}).`;

    const lower = apiMessage.toLowerCase();
    const isAuthError = res.status === 401;
    const isAppNotConfigured =
      res.status === 404 &&
      (lower.includes('google chat app not found') ||
        lower.includes('configure the app') ||
        lower.includes('chat app'));
    const isWorkspaceRequired =
      res.status === 403 &&
      (lower.includes('workspace') ||
        lower.includes('not available') ||
        lower.includes('consumer') ||
        lower.includes('insufficient'));

    throw new GoogleChatApiError(apiMessage, res.status, {
      isAuthError,
      isAppNotConfigured,
      isWorkspaceRequired,
    });
  }

  return json as T;
}

export async function listChatSpaces(accessToken: string): Promise<GoogleChatSpace[]> {
  const data = await chatFetch<{ spaces?: GoogleChatSpace[] }>(
    '/spaces?pageSize=50',
    accessToken
  );
  return data.spaces ?? [];
}

export async function createChatSpace(
  accessToken: string,
  displayName: string,
  description?: string
): Promise<GoogleChatSpace> {
  return chatFetch<GoogleChatSpace>('/spaces', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      spaceType: 'SPACE',
      displayName: displayName.trim(),
      ...(description?.trim()
        ? { spaceDetails: { description: description.trim() } }
        : {}),
    }),
  });
}

export async function listSpaceMessages(
  accessToken: string,
  spaceName: string
): Promise<GoogleChatMessage[]> {
  const data = await chatFetch<{ messages?: GoogleChatMessage[] }>(
    `/${spaceName}/messages?pageSize=40&orderBy=createTime%20desc`,
    accessToken
  );
  return (data.messages ?? []).slice().reverse();
}

export async function sendSpaceMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  return chatFetch<GoogleChatMessage>(`/${spaceName}/messages`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ text: text.trim() }),
  });
}

export async function deleteSpaceMessage(
  accessToken: string,
  messageName: string
): Promise<void> {
  await chatFetch<Record<string, never>>(`/${messageName}`, accessToken, {
    method: 'DELETE',
  });
}

export async function listSpaceMembers(
  accessToken: string,
  spaceName: string
): Promise<GoogleChatMember[]> {
  const data = await chatFetch<{ memberships?: GoogleChatMember[] }>(
    `/${spaceName}/members?pageSize=50`,
    accessToken
  );
  return data.memberships ?? [];
}
