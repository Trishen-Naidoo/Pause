import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createId, removeById } from '../../../shared/actions.ts';
import { toCoachHistory } from '../../../shared/coach.ts';
import type { ChatMessage, CoachChatThread } from '../../../shared/types.ts';
import { postApi } from '../services/api';
import { deleteCoachChatCloud, loadCoachChatsCloud, upsertCoachChatCloud } from '../services/firestoreSync';
import { useApp } from './AppContext';
import { useToast } from './ToastContext';

interface CoachChats {
  chats: CoachChatThread[];
  active: CoachChatThread | null;
  loading: boolean;
  sending: boolean;
  error: string | null;
  send: (text: string, options?: { newChat?: boolean }) => Promise<void>;
  startNew: () => void;
  select: (id: string) => void;
  remove: (id: string) => void;
}

const MAX_TITLE_LENGTH = 44;

function makeTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned.length > MAX_TITLE_LENGTH ? `${cleaned.slice(0, MAX_TITLE_LENGTH - 3).trim()}...` : cleaned;
}

const createMessage = (role: ChatMessage['role'], text: string): ChatMessage => ({
  id: createId(role === 'user' ? 'u' : 'a'),
  role,
  text,
  timestamp: Date.now(),
});

/** Saved coach chats, newest first, and sending a question. */
export function useCoachChats(): CoachChats {
  const { user, isPreview, snapshot, clearCount } = useApp();
  const showToast = useToast();
  const uid = user?.uid ?? null;
  const [chats, setChats] = useState<CoachChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isPreview);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A chat deleted while its answer is on the way must not come back.
  const deletedIds = useRef(new Set<string>());

  // An answer that arrives after the data was cleared, or after signing out, is dropped.
  const liveClearCount = useRef<number | null>(clearCount);

  useEffect(() => {
    liveClearCount.current = clearCount;
    return () => {
      liveClearCount.current = null;
    };
  }, [clearCount]);

  useEffect(() => {
    setChats([]);
    setActiveId(null);
    setError(null);
    if (!uid || isPreview) return undefined;
    let cancelled = false;
    loadCoachChatsCloud(uid)
      .then((saved) => {
        if (cancelled) return;
        setChats((current) => [...current, ...saved.filter((s) => !current.some((c) => c.id === s.id))]);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load your saved chats. You can still ask a question.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, isPreview, clearCount]);

  const store = useCallback(
    async (chat: CoachChatThread, isNew: boolean) => {
      if (deletedIds.current.has(chat.id) || liveClearCount.current !== clearCount) return;
      setChats((current) => [chat, ...removeById(current, chat.id)]);
      if (!uid || isPreview) return;
      try {
        await upsertCoachChatCloud(uid, chat, isNew);
      } catch {
        showToast('Could not save this chat to your account.');
      }
    },
    [uid, isPreview, clearCount, showToast]
  );

  const active = useMemo(() => chats.find((c) => c.id === activeId) ?? null, [chats, activeId]);

  const send = useCallback<CoachChats['send']>(
    async (text, options) => {
      const question = text.trim();
      if (!question || sending) return;
      const existing = options?.newChat ? null : active;
      const earlier = existing?.messages ?? [];
      const asked: CoachChatThread = {
        id: existing?.id ?? createId('chat'),
        title: existing?.title ?? makeTitle(question),
        messages: [...earlier, createMessage('user', question)],
        updatedAt: Date.now(),
      };

      setSending(true);
      setError(null);
      setActiveId(asked.id);
      setChats((current) => [asked, ...removeById(current, asked.id)]);
      try {
        const data = await postApi<{ reply?: unknown }>('/api/coach', {
          snapshot,
          message: question,
          history: toCoachHistory(earlier),
        });
        const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
        if (!reply) throw new Error('The coach did not reply. Please try again.');
        const answered = { ...asked, messages: [...asked.messages, createMessage('assistant', reply)] };
        void store({ ...answered, updatedAt: Date.now() }, existing === null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not reach the coach right now.');
        void store(asked, existing === null);
      } finally {
        setSending(false);
      }
    },
    [active, sending, snapshot, store]
  );

  const startNew = useCallback(() => {
    setError(null);
    setActiveId(null);
  }, []);

  const select = useCallback((id: string) => {
    setError(null);
    setActiveId(id);
  }, []);

  const remove = useCallback(
    (id: string) => {
      deletedIds.current.add(id);
      setChats((current) => removeById(current, id));
      setActiveId((current) => (current === id ? null : current));
      if (!uid || isPreview) return;
      deleteCoachChatCloud(uid, id).catch(() => showToast('Could not delete this chat from your account.'));
    },
    [uid, isPreview, showToast]
  );

  return { chats, active, loading, sending, error, send, startNew, select, remove };
}
