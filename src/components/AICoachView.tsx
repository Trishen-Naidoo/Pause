import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Send,
  Loader2,
  Sparkles,
  Plus,
  Trash2,
  MessageSquare,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import type { ChatMessage, CoachChatThread, FinancialSnapshotPayload } from '../types.ts';
import { formatMoney } from '../utils/finance.ts';
import {
  deleteCoachChatCloud,
  loadCoachChatsCloud,
  upsertCoachChatCloud,
} from '../utils/firestoreSync.ts';

interface AICoachViewProps {
  userId: string;
  snapshot: FinancialSnapshotPayload;
  prefillPrompt?: string | null;
  onClearPrefill?: () => void;
}

const SUGGESTED_QUESTIONS = [
  'How can I save more money?',
  'Where am I spending the most?',
  'Can I afford a big purchase right now?',
  'How can I reach my savings goal faster?',
  'Analyse my spending habits.',
  'Give me a financial plan for the next 30 days.',
];

function createWelcomeMessage(snapshot: FinancialSnapshotPayload): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    text: `Hi! I have your current PAUSE summary in front of me (**${formatMoney(snapshot.totalBalance, snapshot.currency)}** available balance, **${formatMoney(snapshot.dailyAllowance, snapshot.currency)}** daily allowance, **${snapshot.monthlySavingsRate}%** savings rate).\n\nAsk me anything about your spending, goals, or a purchase you're considering.`,
    timestamp: Date.now(),
  };
}

function makeTitleFromPrompt(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length > 44 ? `${cleaned.slice(0, 41).trim()}...` : cleaned;
}

function formatChatTime(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink tabular-nums">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-surface-muted text-xs font-mono text-ink"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return token;
  });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="border-line my-2" />);
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <h3
          key={`h-${i}`}
          className="font-display text-sm font-bold text-ink pt-1.5 first:pt-0"
        >
          {renderInline(headingMatch[1])}
        </h3>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 pl-4 list-disc marker:text-emerald-brand">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="space-y-1.5 pl-5 list-decimal marker:text-emerald-brand marker:font-semibold"
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-2.5">{blocks}</div>;
}

export function AICoachView({
  userId,
  snapshot,
  prefillPrompt,
  onClearPrefill,
}: AICoachViewProps) {
  const [chats, setChats] = useState<CoachChatThread[]>([]);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [draftMessages, setDraftMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(snapshot),
  ]);
  const [mobileChatsOpen, setMobileChatsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pause-coach-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pause-coach-sidebar-collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prefillHandledRef = useRef<string | null>(null);

  const activeChat = activeChatId ? chats.find((c) => c.id === activeChatId) ?? null : null;
  const visibleMessages = activeChat ? activeChat.messages : draftMessages;

  // Load saved chat threads privately for the signed-in user
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setChatsLoading(true);
      try {
        const list = await loadCoachChatsCloud(userId);
        if (cancelled) return;
        setChats(list);
      } catch {
        // Keep usable draft view even if initial history load fails
      } finally {
        if (!cancelled) setChatsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length, loading, activeChatId]);

  useEffect(() => {
    if (!prefillPrompt || prefillHandledRef.current === prefillPrompt) return;
    if (chatsLoading) return;
    prefillHandledRef.current = prefillPrompt;
    setActiveChatId(null);
    setDraftMessages([createWelcomeMessage(snapshot)]);
    void sendMessage(prefillPrompt, null, [createWelcomeMessage(snapshot)]);
    onClearPrefill?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillPrompt, chatsLoading]);

  function handleNewChat() {
    if (loading) return;
    setError(null);
    setActiveChatId(null);
    setDraftMessages([createWelcomeMessage(snapshot)]);
    setMobileChatsOpen(false);
  }

  function handleSelectChat(chatId: string) {
    if (loading) return;
    setError(null);
    setActiveChatId(chatId);
    setMobileChatsOpen(false);
  }

  function handleDeleteChat(chatId: string) {
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
      setDraftMessages([createWelcomeMessage(snapshot)]);
    }
    void deleteCoachChatCloud(userId, chatId).catch(() => {});
  }

  async function sendMessage(
    text: string,
    targetChatId: string | null = activeChatId,
    baseMessages: ChatMessage[] = visibleMessages
  ) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `u-${now.toString(36)}`,
      role: 'user',
      text: trimmed,
      timestamp: now,
    };

    const isNewThread = !targetChatId;
    const threadId = targetChatId ?? `chat-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const existingThread = targetChatId ? chats.find((c) => c.id === targetChatId) ?? null : null;
    const priorPersisted = baseMessages.filter((m) => m.id !== 'welcome');
    const threadTitle =
      existingThread?.title && existingThread.title !== 'New chat'
        ? existingThread.title
        : makeTitleFromPrompt(trimmed);

    const optimisticMessages = [...baseMessages, userMsg];
    const optimisticThread: CoachChatThread = {
      id: threadId,
      title: threadTitle,
      messages: optimisticMessages,
      updatedAt: now,
    };

    setActiveChatId(threadId);
    setChats((prev) => [optimisticThread, ...prev.filter((c) => c.id !== threadId)]);
    setInput('');
    setError(null);
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          snapshot,
          message: trimmed,
          history: priorPersisted.map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });
      const rawText = await res.text();
      let data: { reply?: unknown; error?: unknown } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { reply?: unknown; error?: unknown }) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Received an unexpected reply from the server. Please try again.'
            : `AI Coach returned an error (${res.status}). Please try again.`
        );
      }

      if (!res.ok) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'AI Coach could not reply right now.'
        );
      }

      const replyText = String(data.reply ?? '').trim();
      if (!replyText) {
        throw new Error('No reply received from the AI Coach. Please try again.');
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: replyText,
        timestamp: Date.now(),
      };

      const completedThread: CoachChatThread = {
        id: threadId,
        title: threadTitle,
        messages: [...optimisticMessages, assistantMsg],
        updatedAt: Date.now(),
      };

      setChats((prev) => [completedThread, ...prev.filter((c) => c.id !== threadId)]);
      void upsertCoachChatCloud(userId, completedThread, isNewThread).catch(() => {});
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('The AI Coach took too long to respond. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach AI Coach right now.');
      }
      // Still save the user's message so the conversation isn't lost if they switch chats
      void upsertCoachChatCloud(userId, optimisticThread, isNewThread).catch(() => {});
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  function renderSidebarContent() {
    return (
      <div className="flex flex-col h-full">
        <div className="p-3 border-b border-line flex items-center gap-2">
          <button
            type="button"
            onClick={handleNewChat}
            disabled={loading}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New chat</span>
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Hide chat list"
            title="Hide chat list"
            className="hidden md:inline-flex min-h-[40px] min-w-[40px] rounded-xl hover:bg-surface-muted text-ink-muted hover:text-ink items-center justify-center transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileChatsOpen(false)}
            aria-label="Close chats"
            className="md:hidden min-h-[40px] min-w-[40px] rounded-xl hover:bg-surface-muted text-ink-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {chatsLoading ? (
            <div className="py-8 flex flex-col items-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
              <span>Loading chats...</span>
            </div>
          ) : chats.length === 0 ? (
            <div className="px-3 py-8 text-center space-y-1">
              <MessageSquare className="w-5 h-5 text-ink-muted mx-auto opacity-60" />
              <p className="text-xs text-ink-muted">No saved chats yet.</p>
              <p className="text-[11px] text-ink-muted/80">
                Ask a question to start your first conversation.
              </p>
            </div>
          ) : (
            chats.map((chat) => {
              const selected = chat.id === activeChatId;
              const messageCount = chat.messages.filter((m) => m.role === 'user').length;
              return (
                <div
                  key={chat.id}
                  className={`group flex items-start gap-1 rounded-xl transition-colors ${
                    selected
                      ? 'bg-emerald-soft text-emerald-text'
                      : 'hover:bg-surface-muted text-ink'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectChat(chat.id)}
                    className="flex-1 min-w-0 text-left px-3 py-2.5 cursor-pointer"
                  >
                    <p
                      className={`text-xs font-semibold truncate ${
                        selected ? 'text-emerald-text' : 'text-ink'
                      }`}
                    >
                      {chat.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                      {formatChatTime(chat.updatedAt)} · {messageCount} Q
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteChat(chat.id)}
                    aria-label={`Delete chat ${chat.title}`}
                    className="mt-2 mr-1.5 min-h-[28px] min-w-[28px] rounded-lg text-ink-muted hover:text-crimson-brand hover:bg-crimson-soft inline-flex items-center justify-center md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 flex flex-col h-[calc(100dvh-9rem)] md:h-[calc(100dvh-7rem)] max-h-[820px]">
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
            AI Financial Coach
          </h1>
          <p className="text-sm text-ink-secondary">
            Powered by Sarvam AI using your real PAUSE balance, budgets, transactions, and goals.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileChatsOpen(true)}
            className="md:hidden min-h-[40px] px-3 rounded-xl border border-line bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>Chats{chats.length > 0 ? ` (${chats.length})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Main split panel: Chat History Sidebar + Active Conversation */}
      <div className="flex-1 min-h-0 flex gap-4 overflow-hidden">
        {/* Desktop Chats Sidebar */}
        {!sidebarCollapsed && (
          <aside
            aria-label="Coach conversations"
            className="hidden md:flex md:flex-col w-64 shrink-0 rounded-2xl bg-surface border border-line overflow-hidden"
          >
            {renderSidebarContent()}
          </aside>
        )}

        {/* Active Chat container */}
        <div className="flex-1 min-w-0 rounded-2xl bg-surface border border-line flex flex-col overflow-hidden">
          {/* Active thread header */}
          <div className="px-4 py-2.5 border-b border-line bg-canvas/40 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {sidebarCollapsed && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label="Show chat list"
                  title="Show chat list"
                  className="hidden md:inline-flex min-h-[30px] px-2 rounded-lg border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                  <span>Chats{chats.length > 0 ? ` (${chats.length})` : ''}</span>
                </button>
              )}
              <MessageSquare className="w-3.5 h-3.5 text-emerald-brand shrink-0" />
              <span className="text-xs font-semibold text-ink truncate">
                {activeChat ? activeChat.title : 'New conversation'}
              </span>
            </div>
            {activeChat && (
              <button
                type="button"
                onClick={handleNewChat}
                disabled={loading}
                className="text-xs font-medium text-emerald-brand hover:text-emerald-hover whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                + New chat
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {visibleMessages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-navy-900 text-white whitespace-pre-line'
                      : 'bg-canvas text-ink border border-line'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-text mb-1.5">
                        <Sparkles className="w-3 h-3" />
                        PAUSE Coach
                      </span>
                      <FormattedMessage text={m.text} />
                    </>
                  ) : (
                    <p>{m.text}</p>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-canvas border border-line inline-flex items-center gap-2 text-sm text-ink-secondary">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
                  <span>Analysing your numbers...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text"
              >
                {error}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Suggested prompts */}
          <div className="px-4 py-2.5 border-t border-line bg-canvas/50 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 w-max">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage(q)}
                  className="min-h-[34px] px-3 rounded-lg bg-surface border border-line hover:border-emerald-brand text-xs text-ink-secondary hover:text-ink transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Input bar */}
          <div className="border-t border-line bg-surface px-3 pt-3 pb-2.5 sm:px-4 sm:pt-4 sm:pb-3 space-y-2">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={800}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your budget, savings goals, or a purchase..."
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-canvas border border-line text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="min-h-[46px] min-w-[46px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white inline-flex items-center justify-center gap-1.5 text-sm font-medium transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
            <p className="text-[11px] text-ink-muted text-center">
              AI financial coach can make mistakes.
            </p>
          </div>
        </div>
      </div>

      {/* Mobile slide-over Chats Drawer */}
      {mobileChatsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Saved chats"
          className="md:hidden fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-sm flex"
          onClick={() => setMobileChatsOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-surface border-r border-line shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent()}
          </div>
        </div>
      )}
    </div>
  );
}
