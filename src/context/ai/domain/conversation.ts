/** Tipos de conversación del harness. Independientes de Nest y Prisma. */

export const DEFAULT_CONVERSATION_TITLE = 'Nueva conversación';

export interface AiConversationRecord {
  id: string;
  userId: string;
  title: string;
  providerConfigId: string | null;
  model: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt: Date | null;
  archivedAt: Date | null;
}

/** Deriva un título corto a partir del primer mensaje del usuario. */
export function deriveConversationTitle(
  message: string,
  maxLength = 80,
): string {
  const normalized = message.replace(/\s+/g, ' ').trim();
  if (!normalized) return DEFAULT_CONVERSATION_TITLE;
  return normalized.length > maxLength
    ? `${normalized.slice(0, maxLength - 1).trimEnd()}…`
    : normalized;
}
