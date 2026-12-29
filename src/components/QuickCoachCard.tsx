import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Sparkles,
  Send,
  Loader2,
  Mic,
  Square,
  ArrowUpRight,
  Trash2,
  FileSpreadsheet,
  Volume2,
  RotateCcw,
} from 'lucide-react';
import type { AppLanguageCode } from '../../shared/languages.ts';
import type {
  ChatMessage,
  CoachAction,
  CoachChatThread,
  DebitAccount,
  FinancialSnapshotPayload,
} from '../types.ts';
import { formatProviderAttribution } from '../utils/api.ts';
import {
  shouldAutoApplyCoachAction,
  streamCoachReply,
} from '../utils/coachStream.ts';
import { CoachActionCards } from './CoachActionCards.tsx';
import { formatMoney } from '../utils/finance.ts';
import { parseSpreadsheetFile } from '../utils/spreadsheetImport.ts';
import {
  isBrowserSpeechRecognitionSupported,
  startBrowserSpeechFallback,
  startLiveDictation,
  type LiveDictationSession,
} from '../utils/voiceRecorder.ts';
import {
  getSavedBulbulPrefs,
  speakWithBulbul,
  stopBulbulPlayback,
} from '../utils/tts.ts';

interface QuickCoachCardProps {
  snapshot: FinancialSnapshotPayload;
  language?: AppLanguageCode;
  demoMode?: boolean;
  onExecuteAction: (action: CoachAction) => CoachAction | null;
  onUndoAction: (action: CoachAction) => boolean;
  onSwitchTxAccount: (action: CoachAction, account: DebitAccount) => CoachAction | null;
  onSwitchIncomeMode?: (action: CoachAction, mode: 'split' | DebitAccount) => CoachAction | null;
  onContinueInFullChat: (thread: CoachChatThread) => void;
}

const QUICK_PROMPTS = [
  'Log a Rs 50 lunch',
  'How are my balances?',
  'Log Rs 200 transport',
];

export function QuickCoachCard({
  snapshot,
  language = 'en-IN',
  demoMode = false,
  onExecuteAction,
  onUndoAction,
  onSwitchTxAccount,
  onSwitchIncomeMode,
  onContinueInFullChat,
}: QuickCoachCardProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamPhase, setStreamPhase] = useState<'thinking' | 'writing'>('writing');
  const [streamingText, setStreamingText] = useState('');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceFallbackAvailable, setVoiceFallbackAvailable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [ttsPlayingId, setTtsPlayingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dictationRef = useRef<LiveDictationSession | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      dictationRef.current?.abort();
      dictationRef.current = null;
      stopBulbulPlayback();
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0 || streamingText) {
      threadEndRef.current?.scrollIntoView({ behavior: streamingText ? 'auto' : 'smooth', block: 'nearest' });
    }
  }, [messages.length, streamingText]);

  function updateActionInMessages(messageId: string, updated: CoachAction) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.actions
          ? { ...m, actions: m.actions.map((a) => (a.id === updated.id ? updated : a)) }
          : m
      )
    );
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
    const activeLang = language || getSavedBulbulPrefs().languageCode;
    try {
      const session = useBrowserFallback
        ? startBrowserSpeechFallback({
            languageCode: activeLang,
            onChunkTranscript: (chunk) => {
              setInput((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk).slice(0, 800));
            },
            onError: (msg) => setError(msg),
            onEnded: () => setRecording(false),
          })
        : await startLiveDictation({
            languageCode: activeLang === 'en-IN' ? 'auto' : activeLang,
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
      setError(err instanceof Error ? err.message : 'Microphone permission denied.');
      setVoiceFallbackAvailable(isBrowserSpeechRecognitionSupported());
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
    const prefs = getSavedBulbulPrefs();
    try {
      const spoken = await speakWithBulbul({
        text,
        languageCode: language || prefs.languageCode,
        speaker: prefs.speaker,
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

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || loading || transcribing || uploadingFile) return;

    setError(null);
    setUploadingFile(true);
    try {
      const parsed = await parseSpreadsheetFile(file, snapshot.currency);
      const now = Date.now();
      const incomeItems = parsed.items.filter((i) => i.type === 'income');
      const expenseItems = parsed.items.filter((i) => i.type === 'expense');
      const totalIncome = incomeItems.reduce((s, i) => s + i.amount, 0);
      const totalExpense = expenseItems.reduce((s, i) => s + i.amount, 0);

      const userMsg: ChatMessage = {
        id: `qu-${now.toString(36)}`,
        role: 'user',
        text: `Uploaded ${parsed.fileName}`,
        timestamp: now,
      };

      const totals: string[] = [];
      if (incomeItems.length > 0) {
        totals.push(`${incomeItems.length} income (+${formatMoney(totalIncome, snapshot.currency)})`);
      }
      if (expenseItems.length > 0) {
        totals.push(`${expenseItems.length} expense (-${formatMoney(totalExpense, snapshot.currency)})`);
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
        id: `qa-${(now + 1).toString(36)}`,
        role: 'assistant',
        text: `Found ${parsed.items.length} ${parsed.items.length === 1 ? 'transaction' : 'transactions'} in ${parsed.fileName}${totals.length ? ` (${totals.join(', ')})` : ''}.${parsed.truncated ? ' Showing the first 60 rows.' : ''} Review and tap Import to Ledger below.`,
        timestamp: now + 1,
        actions: [importAction],
        provider: 'local',
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that spreadsheet.');
    } finally {
      setUploadingFile(false);
    }
  }

  async function sendQuickMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || transcribing) return;

    const userMsg: ChatMessage = {
      id: `qu-${Date.now().toString(36)}`,
      role: 'user',
      text: trimmed,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setNotice(null);
    setStreamingText('');
    setStreamPhase('writing');
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 60000);

    try {
      const result = await streamCoachReply({
        snapshot,
        message: trimmed,
        history: messages,
        language,
        demoMode,
        signal: controller.signal,
        onStatus: setStreamPhase,
        onDelta: setStreamingText,
      });

      const processedActions = result.actions.map((act) => {
        if (shouldAutoApplyCoachAction(act) && onExecuteAction) {
          const applied = onExecuteAction(act);
          if (applied) return applied;
        }
        return act;
      });

      const assistantMsg: ChatMessage = {
        id: `qa-${Date.now().toString(36)}`,
        role: 'assistant',
        text: result.reply,
        timestamp: Date.now(),
        provider: result.provider,
        model: result.model,
        ...(processedActions.length > 0 ? { actions: processedActions } : {}),
      };

      setStreamingText('');
      setMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      setStreamingText('');
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('AI Coach took too long to respond.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach AI Coach right now.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuickMessage(input);
  }

  function handleOpenFull() {
    if (messages.length === 0) return;
    const firstUser = messages.find((m) => m.role === 'user')?.text ?? 'Quick chat';
    const title = firstUser.length > 44 ? `${firstUser.slice(0, 41).trim()}...` : firstUser;
    const thread: CoachChatThread = {
      id: `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      messages,
      updatedAt: Date.now(),
    };
    onContinueInFullChat(thread);
  }

  return (
    <section className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">Quick AI Coach</h2>
            <p className="text-xs text-ink-muted">
              Log expenses right from your dashboard — balances above update instantly.
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenFull}
              className="text-xs font-semibold text-emerald-brand hover:text-emerald-hover inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Full chat</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
                setNotice(null);
              }}
              aria-label="Clear quick chat"
              title="Clear quick chat"
              className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-surface-muted text-ink-muted hover:text-crimson-brand inline-flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Inline conversation preview */}
      {(messages.length > 0 || loading) && (
        <div className="max-h-80 overflow-y-auto space-y-3 pr-1">
          {messages.map((m) => {
            const attr = formatProviderAttribution(m.provider, m.model);
            return (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-navy-900 text-white'
                      : 'bg-canvas border border-line text-ink'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 mb-1">
                      <span className="text-[10px] text-ink-muted font-medium min-w-0">
                        {attr ?? 'PAUSE Coach'}
                      </span>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleListen(m.id, m.text)}
                          disabled={ttsLoadingId !== null && ttsLoadingId !== m.id}
                          aria-label={ttsPlayingId === m.id ? 'Stop audio' : 'Listen with Sarvam Bulbul'}
                          title="Listen with Sarvam Bulbul"
                          className="min-h-[24px] px-2 rounded-lg border border-line bg-surface hover:border-emerald-brand text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {ttsLoadingId === m.id ? (
                            <Loader2 className="w-3 h-3 animate-spin text-emerald-brand" />
                          ) : ttsPlayingId === m.id ? (
                            <Square className="w-2.5 h-2.5 fill-current text-crimson-brand" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-emerald-brand" />
                          )}
                          <span>{ttsPlayingId === m.id ? 'Stop' : 'Listen'}</span>
                        </button>
                        <span className="text-[9px] text-ink-muted leading-none">
                          Bulbul · Sarvam TTS
                        </span>
                      </div>
                    </div>
                  )}
                  <p className="whitespace-pre-line">{m.text.replace(/###\s+/g, '').replace(/\*\*/g, '')}</p>
                  {m.actions && (
                    <CoachActionCards
                      messageId={m.id}
                      actions={m.actions}
                      interactive
                      currency={snapshot.currency}
                      onConfirmAction={(msgId, act) => {
                        const applied = onExecuteAction(act);
                        if (applied) updateActionInMessages(msgId, applied);
                      }}
                      onDismissAction={(msgId, act) => {
                        updateActionInMessages(msgId, { ...act, status: 'dismissed' });
                      }}
                      onUndoAction={(msgId, act) => {
                        if (onUndoAction(act)) {
                          updateActionInMessages(msgId, { ...act, status: 'undone' });
                        }
                      }}
                      onSwitchDebitAccount={(msgId, act, nextAccount) => {
                        const updated = onSwitchTxAccount(act, nextAccount);
                        if (updated) updateActionInMessages(msgId, updated);
                      }}
                      onSwitchIncomeMode={(msgId, act, mode) => {
                        if (!onSwitchIncomeMode) return;
                        const updated = onSwitchIncomeMode(act, mode);
                        if (updated) updateActionInMessages(msgId, updated);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex justify-start">
              <div className="max-w-[90%] rounded-2xl px-3.5 py-2.5 bg-canvas border border-line text-sm text-ink-secondary">
                {streamingText ? (
                  <p className="whitespace-pre-line text-ink">
                    {streamingText.replace(/###\s+/g, '').replace(/\*\*/g, '')}
                  </p>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-brand" />
                    <span>
                      {streamPhase === 'thinking'
                        ? 'Checking your accounts...'
                        : 'Updating...'}
                    </span>
                  </span>
                )}
              </div>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>
      )}

      {notice && (
        <p className="text-xs text-ink-secondary bg-canvas border border-line rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      {error && (
        <div role="alert" className="text-xs text-crimson-text bg-crimson-soft border border-crimson-brand/30 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <div className="flex items-center gap-2">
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

      {/* Input form */}
      <div className="space-y-2">
        <form onSubmit={handleSubmit} className="flex items-start gap-1.5 sm:gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
            aria-label="Upload Excel or CSV spreadsheet"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading || transcribing || uploadingFile || recording}
            aria-label="Upload Excel or CSV transactions"
            title="Upload Excel (.xlsx, .xls) or CSV to import into Ledger"
            className="min-h-[44px] min-w-[40px] sm:min-w-[44px] rounded-xl border bg-canvas border-line hover:border-emerald-brand text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {uploadingFile ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-brand" />
            ) : (
              <FileSpreadsheet className="w-4 h-4" />
            )}
          </button>
          <div className="flex flex-col items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void toggleVoiceRecording(false)}
              disabled={loading || uploadingFile || (transcribing && !recording)}
              aria-label={recording ? 'Stop dictation' : 'Live dictate with Sarvam'}
              title={recording ? 'Tap to stop' : 'Live Dictate (Sarvam speech to clean text)'}
              className={`min-h-[44px] min-w-[40px] sm:min-w-[44px] rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${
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
            <span className="text-[9px] sm:text-[10px] text-ink-muted leading-none whitespace-nowrap">
              <span className="sm:hidden">Dictate</span>
              <span className="hidden sm:inline">Dictate · Sarvam</span>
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
                  : 'Try "Log a 50 rupee lunch" or tap Mic to dictate...'
            }
            className="flex-1 min-w-0 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand"
          />
          <button
            type="submit"
            disabled={loading || transcribing || uploadingFile || recording || !input.trim()}
            aria-label="Send to AI Coach"
            className="min-h-[44px] px-2.5 sm:px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-50 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            AI Financial Coach can make mistakes. Always verify numbers and make financial decisions yourself.
          </p>
        </div>
      </div>

      {/* Compact prompt chips */}
      {messages.length === 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading || transcribing}
              onClick={() => void sendQuickMessage(q)}
              className="min-h-[30px] px-2.5 rounded-lg bg-canvas border border-line hover:border-emerald-brand text-[11px] font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
