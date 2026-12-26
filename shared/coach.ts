import type { ChatMessage } from './types.ts';

// Chats saved before this date may quote transaction, goal or item names, so they are not resent to AI.
const PRIVATE_CHATS_SINCE = Date.UTC(2026, 11, 26);
const MAX_TURNS = 10;
const MAX_TURN_LENGTH = 1500;

/** Earlier messages to send with a new coach question. */
export function toCoachHistory(messages: ChatMessage[]): Pick<ChatMessage, 'role' | 'text'>[] {
  return messages
    .filter((m) => m.id !== 'welcome' && m.timestamp >= PRIVATE_CHATS_SINCE)
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: m.text.slice(0, MAX_TURN_LENGTH) }));
}
