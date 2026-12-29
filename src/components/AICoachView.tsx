import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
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
  Mic,
  Square,
  FileSpreadsheet,
  AudioLines,
  Volume2,
  RotateCcw,
} from 'lucide-react';
import type { AppLanguageCode } from '../../shared/languages.ts';
import { getUiCopy } from '../../shared/i18n.ts';
import type {
  ChatMessage,
  CoachAction,
  CoachChatThread,
  DebitAccount,
  FinancialSnapshotPayload,
} from '../types.ts';
import { formatProviderAttribution } from '../utils/api.ts';
import { formatMoney } from '../utils/finance.ts';
import {
  shouldAutoApplyCoachAction,
  streamCoachReply,
} from '../utils/coachStream.ts';
import {
  deleteCoachChatCloud,
  loadCoachChatsCloud,
  upsertCoachChatCloud,
} from '../utils/firestoreSync.ts';
import { CoachActionCards } from './CoachActionCards.tsx';
import { QuickTranslateAction } from './QuickTranslateAction.tsx';
import { parseSpreadsheetFile } from '../utils/spreadsheetImport.ts';
import {
  isBrowserSpeechRecognitionSupported,
  startBrowserSpeechFallback,
  startLiveDictation,
  transcribeLongAudioFile,
  type LiveDictationSession,
} from '../utils/voiceRecorder.ts';
import {
  BULBUL_LANGUAGES,
  BULBUL_SPEAKERS,
  getSavedBulbulPrefs,
  saveBulbulPrefs,
  speakWithBulbul,
  stopBulbulPlayback,
  type BulbulLanguageCode,
  type BulbulSpeakerId,
} from '../utils/tts.ts';

interface AICoachViewProps {
  userId: string;
  snapshot: FinancialSnapshotPayload;
  language?: AppLanguageCode;
  onChangeLanguage?: (lang: AppLanguageCode) => void;
  demoMode?: boolean;
  prefillPrompt?: string | null;
  onClearPrefill?: () => void;
  initialChatId?: string | null;
  onClearInitialChatId?: () => void;
  onExecuteAction?: (action: CoachAction) => CoachAction | null;
  onUndoAction?: (action: CoachAction) => boolean;
  onSwitchTxAccount?: (action: CoachAction, account: DebitAccount) => CoachAction | null;
  onSwitchIncomeMode?: (action: CoachAction, mode: 'split' | DebitAccount) => CoachAction | null;
}

const SUGGESTED_QUESTIONS = [
  'Log a Rs 50 lunch',
  'How can I save more money?',
  'Where am I spending the most?',
  'Can I afford a big purchase right now?',
  'How can I reach my savings goal faster?',
  'Give me a financial plan for the next 30 days.',
];

function createWelcomeMessage(snapshot: FinancialSnapshotPayload): ChatMessage {
  const personal = snapshot.personalBalance ?? snapshot.totalBalance;
  const savings = snapshot.savingsBalance ?? 0;
  const emergency = snapshot.emergencyBalance ?? 0;
  return {
    id: 'welcome',
    role: 'assistant',
    text: `Hi! I have your live **PAUSE** balances in front of me (**${formatMoney(personal, snapshot.currency)}** Personal spending, **${formatMoney(savings, snapshot.currency)}** Total savings account, **${formatMoney(emergency, snapshot.currency)}** Emergency fund, and **${formatMoney(snapshot.dailyAllowance, snapshot.currency)}** daily allowance).\n\nTell me something like **"Log a 50 rupee lunch"** and I'll record it right away and ask which account to debit from — or ask any question about your spending and goals.`,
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
  language,
  onChangeLanguage,
  demoMode = false,
  prefillPrompt,
  onClearPrefill,
  initialChatId,
  onClearInitialChatId,
  onExecuteAction,
  onUndoAction,
  onSwitchTxAccount,
  onSwitchIncomeMode,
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
  const [streamPhase, setStreamPhase] = useState<'thinking' | 'writing'>('writing');
  const [streamingText, setStreamingText] = useState('');
  const [streamingActions, setStreamingActions] = useState<CoachAction[]>([]);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceFallbackAvailable, setVoiceFallbackAvailable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [ttsLang, setTtsLang] = useState<BulbulLanguageCode>(
    () => language ?? getSavedBulbulPrefs().languageCode
  );
  const [ttsSpeaker, setTtsSpeaker] = useState<BulbulSpeakerId>(() => getSavedBulbulPrefs().speaker);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [ttsPlayingId, setTtsPlayingId] = useState<string | null>(null);

  useEffect(() => {
    if (language && language !== ttsLang) {
      setTtsLang(language);
    }
  }, [language, ttsLang]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prefillHandledRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const dictationRef = useRef<LiveDictationSession | null>(null);

  const activeChat = activeChatId ? chats.find((c) => c.id === activeChatId) ?? null : null;
  const visibleMessages = activeChat ? activeChat.messages : draftMessages;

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
    if (!initialChatId || chatsLoading) return;
    if (chats.some((c) => c.id === initialChatId)) {
      setActiveChatId(initialChatId);
    }
    onClearInitialChatId?.();
  }, [initialChatId, chats, chatsLoading, onClearInitialChatId]);

  useEffect(() => {
    return () => {
      dictationRef.current?.abort();
      dictationRef.current = null;
      stopBulbulPlayback();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streamingText ? 'auto' : 'smooth' });
  }, [visibleMessages.length, loading, streamingText, activeChatId]);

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
    if (loading || transcribing) return;
    setError(null);
    setActiveChatId(null);
    setDraftMessages([createWelcomeMessage(snapshot)]);
    setMobileChatsOpen(false);
  }

  function handleSelectChat(chatId: string) {
    if (loading || transcribing) return;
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

  function persistUpdatedAction(messageId: string, updated: CoachAction) {
    if (!activeChatId) return;
    let updatedThread: CoachChatThread | null = null;
    setChats((prev) =>
      prev.map((chat) => {
        if (chat.id !== activeChatId) return chat;
        const nextChat: CoachChatThread = {
          ...chat,
          messages: chat.messages.map((m) =>
            m.id === messageId && m.actions
              ? {
                  ...m,
                  actions: m.actions.map((a) => (a.id === updated.id ? updated : a)),
                }
              : m
          ),
        };
        updatedThread = nextChat;
        return nextChat;
      })
    );

    if (updatedThread) {
      void upsertCoachChatCloud(userId, updatedThread, false).catch(() => {});
    }
  }

  async function toggleVoiceRecording(useBrowserFallback = false) {
    if (loading || (transcribing && !recording)) return;

    if (recording) {
      const session = dictationRef.current;
      dictationRef.current = null;
      setRecording(false);
      if (session) {
        setTranscribing(true);
        try {
          await session.stop();
        } finally {
          setTranscribing(false);
        }
      }
      return;
    }

    setError(null);
    setNotice(null);
    setVoiceFallbackAvailable(false);
    try {
      const session = useBrowserFallback
        ? startBrowserSpeechFallback({
            languageCode: ttsLang,
            onChunkTranscript: (chunk) => {
              setInput((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk).slice(0, 800));
            },
            onError: (msg) => setError(msg),
            onEnded: () => setRecording(false),
          })
        : await startLiveDictation({
            languageCode: ttsLang === 'en-IN' ? 'auto' : ttsLang,
            demoMode,
            onChunkTranscript: (chunk) => {
              setInput((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk).slice(0, 800));
            },
            onChunkPending: setTranscribing,
            onError: (msg) => {
              setError(msg);
              setVoiceFallbackAvailable(isBrowserSpeechRecognitionSupported());
            },
            onEnded: () => setRecording(false),
          });
      dictationRef.current = session;
      setRecording(true);
      if (useBrowserFallback || demoMode) {
        setNotice('Using browser speech input fallback.');
      }
    } catch (err) {
      dictationRef.current = null;
      setRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone permission was denied or no microphone was found.'
      );
      setVoiceFallbackAvailable(isBrowserSpeechRecognitionSupported());
    }
  }

  async function handleLongAudioUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || loading || transcribing || recording) return;

    setError(null);
    setNotice(null);
    setTranscribing(true);
    try {
      const res = await transcribeLongAudioFile(file, ttsLang === 'en-IN' ? 'auto' : ttsLang);
      setInput((prev) =>
        (prev.trim() ? `${prev.trim()} ${res.transcript}` : res.transcript).slice(0, 800)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to transcribe audio recording.');
      setVoiceFallbackAvailable(isBrowserSpeechRecognitionSupported());
    } finally {
      setTranscribing(false);
    }
  }

  async function handleToggleListen(messageId: string, text: string) {
    if (ttsPlayingId === messageId) {
      stopBulbulPlayback();
      setTtsPlayingId(null);
      return;
    }
    setError(null);
    setNotice(null);
    setTtsLoadingId(messageId);
    try {
      const spoken = await speakWithBulbul({
        text,
        languageCode: ttsLang,
        speaker: ttsSpeaker,
        demoMode,
        onStopOrEnd: () => {
          setTtsPlayingId((curr) => (curr === messageId ? null : curr));
        },
      });
      setTtsPlayingId(messageId);
      if (spoken.warning) {
        setNotice(spoken.warning);
      }
    } catch (err) {
      setTtsPlayingId(null);
      setError(err instanceof Error ? err.message : 'Unable to play Sarvam Bulbul voice.');
    } finally {
      setTtsLoadingId((curr) => (curr === messageId ? null : curr));
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || loading || transcribing || uploadingFile) return;

    setError(null);
    setUploadingFile(true);
    try {
      const parsed = await parseSpreadsheetFile(file, snapshot.currency);
      const now = Date.now();
      const threadId =
        activeChatId ?? `chat-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const isNewThread = !activeChatId;
      const existingThread = activeChatId ? chats.find((c) => c.id === activeChatId) ?? null : null;
      const priorMessages = visibleMessages;
      const incomeItems = parsed.items.filter((i) => i.type === 'income');
      const expenseItems = parsed.items.filter((i) => i.type === 'expense');
      const totalIncome = incomeItems.reduce((s, i) => s + i.amount, 0);
      const totalExpense = expenseItems.reduce((s, i) => s + i.amount, 0);

      const userMsg: ChatMessage = {
        id: `u-${now.toString(36)}`,
        role: 'user',
        text: `Uploaded ${parsed.fileName}`,
        timestamp: now,
      };

      const summaryParts = [
        `I found **${parsed.items.length}** ${parsed.items.length === 1 ? 'transaction' : 'transactions'} in **${parsed.fileName}**`,
      ];
      const totals: string[] = [];
      if (incomeItems.length > 0) {
        totals.push(`${incomeItems.length} income (+${formatMoney(totalIncome, snapshot.currency)})`);
      }
      if (expenseItems.length > 0) {
        totals.push(`${expenseItems.length} expense (-${formatMoney(totalExpense, snapshot.currency)})`);
      }
      if (totals.length > 0) {
        summaryParts.push(`(${totals.join(', ')})`);
      }

      const notes: string[] = [];
      if (parsed.truncated) {
        notes.push('Only the first 60 rows were loaded so everything stays fast and safe.');
      }
      if (parsed.source === 'local') {
        notes.push('Parsed directly in your browser.');
      }

      const importAction: CoachAction = {
        id: `imp-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'import_transactions',
        label: `Import ${parsed.items.length} transactions from ${parsed.fileName}`,
        fileName: parsed.fileName,
        items: parsed.items,
        status: 'pending',
      };

      const assistantMsg: ChatMessage = {
        id: `a-${(now + 1).toString(36)}`,
        role: 'assistant',
        text: `${summaryParts.join(' ')}.${notes.length ? `\n\n${notes.join(' ')}` : ''}\n\nReview the green income and red expense rows below, pick which account to debit expenses from, and tap **Import to Ledger**.`,
        timestamp: now + 1,
        actions: [importAction],
      };

      const nextMessages = [...priorMessages, userMsg, assistantMsg];
      const nextThread: CoachChatThread = {
        id: threadId,
        title:
          existingThread?.title && existingThread.title !== 'New chat'
            ? existingThread.title
            : makeTitleFromPrompt(`Import ${parsed.fileName}`),
        messages: nextMessages,
        updatedAt: now + 1,
      };

      setActiveChatId(threadId);
      setChats((prev) => [nextThread, ...prev.filter((c) => c.id !== threadId)]);
      void upsertCoachChatCloud(userId, nextThread, isNewThread).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that spreadsheet.');
    } finally {
      setUploadingFile(false);
    }
  }

  async function sendMessage(
    text: string,
    targetChatId: string | null = activeChatId,
    baseMessages: ChatMessage[] = visibleMessages
  ) {
    const trimmed = text.trim();
    if (!trimmed || loading || transcribing) return;

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `u-${now.toString(36)}`,
      role: 'user',
      text: trimmed,
      timestamp: now,
    };

    const isNewThread = !targetChatId;
    const threadId =
      targetChatId ?? `chat-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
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
    setNotice(null);
    setStreamingText('');
    setStreamingActions([]);
    setStreamPhase('writing');
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 60000);

    try {
      const result = await streamCoachReply({
        snapshot,
        message: trimmed,
        history: priorPersisted,
        language: ttsLang,
        demoMode,
        signal: controller.signal,
        onStatus: setStreamPhase,
        onDelta: setStreamingText,
        onActions: setStreamingActions,
      });

      const processedActions = result.actions.map((act) => {
        if (shouldAutoApplyCoachAction(act) && onExecuteAction) {
          const applied = onExecuteAction(act);
          if (applied) return applied;
        }
        return act;
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: result.reply,
        timestamp: Date.now(),
        provider: result.provider,
        model: result.model,
        ...(processedActions.length > 0 ? { actions: processedActions } : {}),
      };

      const completedThread: CoachChatThread = {
        id: threadId,
        title: threadTitle,
        messages: [...optimisticMessages, assistantMsg],
        updatedAt: Date.now(),
      };

      setStreamingText('');
      setStreamingActions([]);
      setChats((prev) => [completedThread, ...prev.filter((c) => c.id !== threadId)]);
      void upsertCoachChatCloud(userId, completedThread, isNewThread).catch(() => {});
    } catch (err) {
      setStreamingText('');
      setStreamingActions([]);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('The AI Coach took too long to respond. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach AI Coach right now.');
      }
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
            disabled={loading || transcribing}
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
            {getUiCopy(language).coach.title}
          </h1>
          <p className="text-sm text-ink-secondary">
            {getUiCopy(language).coach.subtitle}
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
          <div className="px-4 py-2.5 border-b border-line bg-canvas/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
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
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 shrink-0 max-w-full">
              <div className="flex flex-col items-start sm:items-end gap-0.5">
                <div className="flex items-center gap-1.5" title="Sarvam Bulbul voice & language">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-brand shrink-0" />
                  <select
                    aria-label="Bulbul voice language"
                    value={ttsLang}
                    onChange={(e) => {
                      const next = e.target.value as BulbulLanguageCode;
                      setTtsLang(next);
                      saveBulbulPrefs(next, ttsSpeaker);
                      onChangeLanguage?.(next);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-surface border border-line text-[11px] font-medium text-ink focus:border-emerald-brand"
                  >
                    {BULBUL_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Bulbul voice speaker"
                    value={ttsSpeaker}
                    onChange={(e) => {
                      const next = e.target.value as BulbulSpeakerId;
                      setTtsSpeaker(next);
                      saveBulbulPrefs(ttsLang, next);
                    }}
                    className="hidden sm:inline-block min-h-[28px] px-2 rounded-lg bg-surface border border-line text-[11px] font-medium text-ink focus:border-emerald-brand"
                  >
                    {BULBUL_SPEAKERS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="text-[10px] text-ink-muted leading-none">
                  Bulbul · Sarvam TTS
                </span>
              </div>
              {activeChat && (
                <button
                  type="button"
                  onClick={handleNewChat}
                  disabled={loading || transcribing}
                  className="text-xs font-medium text-emerald-brand hover:text-emerald-hover whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  + New chat
                </button>
              )}
            </div>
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
                      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-3 mb-1.5">
                        <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-emerald-text pt-0.5 min-w-0">
                          <Sparkles className="w-3 h-3" />
                          <span>PAUSE Coach</span>
                          {formatProviderAttribution(m.provider, m.model) && (
                            <span className="text-[10px] font-normal text-ink-muted">
                              · {formatProviderAttribution(m.provider, m.model)}
                            </span>
                          )}
                        </span>
                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleListen(m.id, m.text)}
                            disabled={ttsLoadingId !== null && ttsLoadingId !== m.id}
                            aria-label={ttsPlayingId === m.id ? 'Stop reading aloud' : 'Read aloud with Sarvam Bulbul'}
                            title="Listen with Sarvam Bulbul"
                            className="min-h-[26px] px-2 rounded-lg border border-line bg-surface hover:border-emerald-brand text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {ttsLoadingId === m.id ? (
                              <Loader2 className="w-3 h-3 animate-spin text-emerald-brand" />
                            ) : ttsPlayingId === m.id ? (
                              <Square className="w-2.5 h-2.5 fill-current text-crimson-brand" />
                            ) : (
                              <Volume2 className="w-3 h-3 text-emerald-brand" />
                            )}
                            <span>{ttsPlayingId === m.id ? getUiCopy(language).buy.stop : getUiCopy(language).buy.listen}</span>
                          </button>
                          <span className="text-[9px] text-ink-muted leading-none">
                            Bulbul · Sarvam TTS
                          </span>
                        </div>
                      </div>
                      <FormattedMessage text={m.text} />
                      <div className="mt-2 pt-2 border-t border-line/60 flex items-center justify-between gap-2">
                        <QuickTranslateAction
                          text={m.text}
                          language={language ?? 'en-IN'}
                          demoMode={demoMode}
                          compact
                        />
                      </div>
                      {m.actions && (
                        <CoachActionCards
                          messageId={m.id}
                          actions={m.actions}
                          interactive
                          currency={snapshot.currency}
                          onConfirmAction={(msgId, act) => {
                            if (!onExecuteAction) return;
                            const applied = onExecuteAction(act);
                            if (applied) persistUpdatedAction(msgId, applied);
                          }}
                          onDismissAction={(msgId, act) => {
                            persistUpdatedAction(msgId, { ...act, status: 'dismissed' });
                          }}
                          onUndoAction={(msgId, act) => {
                            if (onUndoAction?.(act)) {
                              persistUpdatedAction(msgId, { ...act, status: 'undone' });
                            }
                          }}
                          onSwitchDebitAccount={(msgId, act, nextAccount) => {
                            if (!onSwitchTxAccount) return;
                            const updated = onSwitchTxAccount(act, nextAccount);
                            if (updated) persistUpdatedAction(msgId, updated);
                          }}
                          onSwitchIncomeMode={(msgId, act, mode) => {
                            if (!onSwitchIncomeMode) return;
                            const updated = onSwitchIncomeMode(act, mode);
                            if (updated) persistUpdatedAction(msgId, updated);
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <p>{m.text}</p>
                  )}
                </div>
              </div>
            ))}

            {loading && (streamingText || streamingActions.length > 0) && (
              <div className="flex justify-start">
                <div className="max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed bg-canvas text-ink border border-line">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-text mb-1.5">
                    <Sparkles className="w-3 h-3" />
                    PAUSE Coach
                  </span>
                  {streamingText && <FormattedMessage text={streamingText} />}
                  <CoachActionCards
                    messageId="streaming"
                    actions={streamingActions}
                    interactive={false}
                    currency={snapshot.currency}
                    onConfirmAction={() => {}}
                    onDismissAction={() => {}}
                    onUndoAction={() => {}}
                    onSwitchDebitAccount={() => {}}
                  />
                </div>
              </div>
            )}

            {loading && !streamingText && streamingActions.length === 0 && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-canvas border border-line inline-flex items-center gap-2 text-sm text-ink-secondary">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
                  <span>
                    {streamPhase === 'thinking'
                      ? 'Thinking through your numbers...'
                      : 'Analysing your numbers...'}
                  </span>
                </div>
              </div>
            )}

            {notice && (
              <div className="rounded-xl bg-surface-muted border border-line px-4 py-2.5 text-xs text-ink-secondary">
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text flex flex-wrap items-center justify-between gap-2"
              >
                <span>{error}</span>
                <div className="flex items-center gap-2 text-xs">
                  {voiceFallbackAvailable && (
                    <button
                      type="button"
                      onClick={() => void toggleVoiceRecording(true)}
                      className="font-semibold underline cursor-pointer"
                    >
                      Use browser voice
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Dismiss</span>
                  </button>
                </div>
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
                  disabled={loading || transcribing}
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
            <form onSubmit={handleSubmit} className="flex items-start gap-1.5 sm:gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
                aria-label="Upload Excel or CSV spreadsheet"
              />
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.aac,.flac"
                onChange={(e) => void handleLongAudioUpload(e)}
                className="hidden"
                aria-label="Upload audio recording for Sarvam Dictate"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading || transcribing || uploadingFile || recording}
                aria-label="Upload Excel or CSV transactions"
                title="Upload Excel (.xlsx, .xls) or CSV to import into Ledger"
                className="min-h-[46px] min-w-[40px] sm:min-w-[44px] px-2 sm:px-2.5 rounded-xl border bg-canvas border-line hover:border-emerald-brand text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                {uploadingFile ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
              </button>
              <div className="flex flex-col items-center gap-1 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    disabled={loading || transcribing || uploadingFile || recording}
                    aria-label="Transcribe long audio recording"
                    title="Upload a long audio recording (Sarvam Dictate)"
                    className="hidden sm:inline-flex min-h-[46px] min-w-[44px] px-2.5 rounded-xl border bg-canvas border-line hover:border-emerald-brand text-ink-secondary hover:text-ink items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <AudioLines className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecording(false)}
                    disabled={loading || uploadingFile || (transcribing && !recording)}
                    aria-label={
                      recording
                        ? 'Stop live dictation'
                        : transcribing
                          ? 'Transcribing voice'
                          : 'Live dictate with Sarvam'
                    }
                    title={
                      recording
                        ? 'Tap to finish live dictation'
                        : 'Live Dictate (Sarvam speech to clean text)'
                    }
                    className={`min-h-[46px] min-w-[40px] sm:min-w-[46px] px-2 sm:px-3 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${
                      recording
                        ? 'bg-crimson-brand border-crimson-brand text-white animate-pulse'
                        : 'bg-canvas border-line hover:border-emerald-brand text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {transcribing && !recording ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
                    ) : recording ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <span className="text-[9px] sm:text-[10px] text-ink-muted leading-none whitespace-nowrap">
                  <span className="sm:hidden">Dictate</span>
                  <span className="hidden sm:inline">Dictate · Sarvam STT</span>
                </span>
              </div>
              <input
                type="text"
                maxLength={800}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  uploadingFile
                    ? 'Reading spreadsheet...'
                    : recording
                      ? 'Live Dictate listening — speak naturally...'
                      : transcribing
                        ? 'Finalizing Sarvam Dictate text...'
                        : 'Try "Log a 50 rupee lunch", dictate, or upload Excel/audio...'
                }
                className="flex-1 min-w-0 min-h-[46px] px-3 sm:px-4 rounded-xl bg-canvas border border-line text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand"
              />
              <button
                type="submit"
                disabled={loading || transcribing || uploadingFile || recording || !input.trim()}
                aria-label="Send message"
                className="min-h-[46px] min-w-[40px] sm:min-w-[46px] px-2.5 sm:px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white inline-flex items-center justify-center gap-1.5 text-sm font-medium transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
            <div className="space-y-0.5 text-center">
              <p className="text-[11px] text-ink-muted">
                Expenses log right away to Personal spending — tap Total savings account, Personal, or Emergency anytime to switch, or Undo.
              </p>
              <p className="text-[11px] text-ink-muted/90 font-medium">
                {getUiCopy(language).coach.disclaimer}
              </p>
            </div>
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
