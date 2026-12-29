import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { getLanguageMeta, type AppLanguageCode } from '../../shared/languages.ts';
import type {
  CurrencyCode,
  FinancialSnapshotPayload,
  VoiceAgentTurnResult,
} from '../../shared/types.ts';
import { postApi, sanitizeModelLabel } from '../utils/api.ts';
import { formatMoney } from '../utils/finance.ts';
import { getSavedBulbulPrefs, isWebSpeechSynthesisSupported } from '../utils/tts.ts';
import {
  startLiveDictation,
  type LiveDictationSession,
} from '../utils/voiceRecorder.ts';

interface VoiceInterventionModalProps {
  open: boolean;
  onClose: () => void;
  item: string;
  price: number;
  essential: boolean;
  currency: CurrencyCode;
  language: AppLanguageCode;
  demoMode?: boolean;
  snapshot: FinancialSnapshotPayload;
  onSkipAndSave: () => void;
  onWait24h: () => void;
}

interface TurnMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export function VoiceInterventionModal({
  open,
  onClose,
  item,
  price,
  essential,
  currency,
  language,
  demoMode = false,
  snapshot,
  onSkipAndSave,
  onWait24h,
}: VoiceInterventionModalProps) {
  const [messages, setMessages] = useState<TurnMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [lastAttribution, setLastAttribution] = useState<string>('Voice Agents · Saaras + 105B + Bulbul');
  const [recommended, setRecommended] = useState<'skip' | 'wait24h' | 'buy' | 'continue'>('wait24h');
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dictationRef = useRef<LiveDictationSession | null>(null);
  const startedRef = useRef(false);

  function stopAllAudio() {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = '';
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (isWebSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
  }

  function stopMic() {
    if (dictationRef.current) {
      dictationRef.current.abort();
      dictationRef.current = null;
    }
    setListening(false);
  }

  function playFallbackSpeech(text: string) {
    if (!isWebSpeechSynthesisSupported()) return;
    try {
      window.speechSynthesis.cancel();
      const meta = getLanguageMeta(language);
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = meta.speechLang;
      utt.onend = () => setSpeaking(false);
      utt.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utt);
    } catch {
      setSpeaking(false);
    }
  }

  async function playAgentAudio(res: VoiceAgentTurnResult) {
    stopAllAudio();
    if (res.audioBase64) {
      try {
        const mime = res.mimeType || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${res.audioBase64}`);
        audioRef.current = audio;
        setSpeaking(true);
        audio.onended = () => setSpeaking(false);
        audio.onerror = () => {
          setSpeaking(false);
          playFallbackSpeech(res.reply);
        };
        await audio.play();
        setStatusNote('Playing Bulbul v3 voice');
        return;
      } catch {
        setSpeaking(false);
      }
    }
    setStatusNote(demoMode ? 'Demo Preview · browser voice' : 'Browser voice fallback');
    playFallbackSpeech(res.reply);
  }

  async function sendTurn(userText?: string) {
    setError(null);
    setLoading(true);
    const trimmed = userText?.trim() ?? '';
    const historyPayload = messages.map((m) => ({ role: m.role, text: m.text }));
    if (trimmed) {
      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, role: 'user', text: trimmed },
      ]);
      setInput('');
    }
    try {
      const { speaker } = getSavedBulbulPrefs();
      const res = await postApi<VoiceAgentTurnResult>('/api/voice-agent/turn', {
        item,
        price,
        essential,
        language,
        speaker,
        demoMode,
        snapshot,
        message: trimmed || undefined,
        history: historyPayload,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: res.reply },
      ]);
      if (res.recommendedAction) setRecommended(res.recommendedAction);
      const safeModel = sanitizeModelLabel(res.model, 'sarvam-105b + bulbul:v3');
      setLastAttribution(
        res.provider === 'gemini'
          ? `Gemini backup · ${safeModel}`
          : res.provider === 'demo'
            ? 'Demo preview · Voice Agents'
            : `Voice Agents · ${safeModel}`
      );
      void playAgentAudio(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice agent is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) {
      stopAllAudio();
      stopMic();
      startedRef.current = false;
      return;
    }
    if (!startedRef.current) {
      startedRef.current = true;
      setMessages([]);
      setError(null);
      setStatusNote(null);
      void sendTurn();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopAllAudio();
      stopMic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function toggleMic() {
    if (listening) {
      const session = dictationRef.current;
      dictationRef.current = null;
      setListening(false);
      await session?.stop();
      return;
    }
    stopAllAudio();
    setError(null);
    try {
      setListening(true);
      const session = await startLiveDictation({
        languageCode: language,
        sttEngine: 'saaras',
        demoMode,
        onChunkTranscript: (chunk) => {
          setInput((prev) => (prev ? `${prev} ${chunk}` : chunk));
        },
        onError: (msg) => setError(msg),
        onEnded: () => setListening(false),
      });
      dictationRef.current = session;
    } catch (err) {
      setListening(false);
      setError(err instanceof Error ? err.message : 'Microphone unavailable.');
    }
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Voice Pause Intervention"
      className="fixed inset-0 z-50 bg-navy-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-surface border border-line shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-line bg-canvas/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-2xl bg-emerald-soft text-emerald-brand inline-flex items-center justify-center shrink-0">
              <PhoneCall className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-ink truncate">
                Live Pause Intervention
              </h2>
              <p className="text-[11px] text-ink-muted line-clamp-2 sm:truncate">
                {item} · {formatMoney(price, currency)} · Powered by {lastAttribution}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="End voice intervention"
            className="min-h-[34px] min-w-[34px] rounded-xl border border-line bg-surface hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Transcript */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 min-h-[200px]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-navy-900 text-white'
                    : 'bg-canvas border border-line text-ink'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-ink-muted px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-brand" />
              <span>Thinking & preparing voice response...</span>
            </div>
          )}

          {speaking && (
            <div className="flex items-center gap-2 text-xs text-emerald-text px-1">
              <Volume2 className="w-3.5 h-3.5" />
              <span>{statusNote || 'Speaking...'}</span>
              <button
                type="button"
                onClick={stopAllAudio}
                className="underline text-ink-muted hover:text-ink cursor-pointer"
              >
                Mute
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-crimson-brand/40 bg-crimson-soft/40 p-2.5 text-xs text-crimson-text">
              {error}
            </div>
          )}
        </div>

        {/* Quick Decision Actions */}
        <div className="px-4 sm:px-5 pt-2 pb-3 flex flex-wrap gap-2 border-t border-line bg-canvas/40">
          <button
            type="button"
            onClick={() => {
              stopAllAudio();
              stopMic();
              onSkipAndSave();
              onClose();
            }}
            className={`flex-1 min-w-[140px] min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              recommended === 'skip'
                ? 'bg-emerald-brand hover:bg-emerald-hover text-white'
                : 'bg-emerald-soft text-emerald-text hover:opacity-90'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Skip & save {formatMoney(price, currency)}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopAllAudio();
              stopMic();
              onWait24h();
              onClose();
            }}
            className={`flex-1 min-w-[140px] min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              recommended === 'wait24h'
                ? 'bg-navy-900 hover:bg-navy-800 text-white'
                : 'bg-surface border border-line text-ink hover:bg-surface-muted'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Wait 24 hours</span>
          </button>
        </div>

        {/* Voice / Text Reply Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim() && !loading) void sendTurn(input);
          }}
          className="p-4 pt-2 flex items-center gap-2 border-t border-line bg-surface"
        >
          <button
            type="button"
            onClick={() => void toggleMic()}
            aria-label={listening ? 'Stop listening' : 'Speak reply'}
            title={listening ? 'Stop listening' : 'Speak with Saaras / Web Speech'}
            className={`min-h-[42px] min-w-[42px] rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'bg-crimson-brand border-crimson-brand text-white'
                : 'bg-canvas border-line text-ink-secondary hover:border-emerald-brand hover:text-ink'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Listening...' : 'Tell the coach why you want it...'}
            className="flex-1 min-w-0 min-h-[42px] px-3 sm:px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send reply"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-40 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
