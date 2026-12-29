import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Upload, X, CheckCircle2 } from 'lucide-react';
import type { CurrencyCode, ScannedReceipt } from '../../shared/types.ts';
import { postApi, sanitizeModelLabel } from '../utils/api.ts';
import { formatMoney } from '../utils/finance.ts';

interface DocumentParseButtonProps {
  currency: CurrencyCode;
  demoMode?: boolean;
  onParsedReview: (doc: ScannedReceipt) => void;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE_BYTES = 7 * 1024 * 1024;

interface ParseApiResponse {
  document: ScannedReceipt;
  provider?: 'sarvam' | 'gemini' | 'demo';
  model?: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

export function DocumentParseButton({
  currency,
  demoMode = false,
  onParsedReview,
}: DocumentParseButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParseApiResponse | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  function resetModal() {
    setError(null);
    setFileName(null);
    setParsed(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setParsed(null);

    const mime = (file.type || '').toLowerCase();
    if (!ACCEPTED_TYPES.includes(mime)) {
      setError('Please upload a JPG, PNG, WebP image or a PDF statement.');
      return;
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setError('File must be smaller than 7 MB.');
      return;
    }

    setFileName(file.name);
    setLoading(true);
    try {
      const fileBase64 = await fileToBase64(file);
      const data = await postApi<ParseApiResponse>('/api/document-parse', {
        fileBase64,
        mimeType: mime,
        currency,
        demoMode,
      });
      if (!data?.document) {
        throw new Error('Could not extract details from that document.');
      }
      setParsed(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse document right now.');
    } finally {
      setLoading(false);
    }
  }

  const providerLabel =
    parsed?.provider === 'gemini'
      ? `Gemini backup · ${sanitizeModelLabel(parsed.model, 'gemini-2.5-flash')}`
      : parsed?.provider === 'demo'
        ? 'Demo preview · Document AI'
        : `Document AI · ${sanitizeModelLabel(parsed?.model, 'sarvam-vision')}`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          resetModal();
          setOpen(true);
        }}
        className="min-h-[42px] px-3 sm:px-4 rounded-xl bg-surface border border-line hover:border-emerald-brand text-xs sm:text-sm font-medium text-ink inline-flex items-center gap-1.5 transition-colors sm:whitespace-nowrap cursor-pointer"
      >
        <FileText className="w-4 h-4 text-emerald-brand" />
        <span>Scan Receipt / Statement</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Scan Receipt or Statement"
          className="fixed inset-0 z-50 bg-navy-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface border border-line p-4 sm:p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3.5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  Scan Receipt / Statement
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Powered by Document AI · Sarvam Vision
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close document scanner"
                className="min-h-[36px] min-w-[36px] rounded-xl border border-line hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-ink-secondary leading-relaxed">
                Upload a receipt photo (JPG, PNG, WebP) or a PDF bank/card statement. We extract the
                merchant, date, amount, and suggested category so you can review it before saving.
              </p>

              <label className="block rounded-2xl border-2 border-dashed border-line hover:border-emerald-brand bg-canvas p-6 text-center transition-colors cursor-pointer">
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                {loading ? (
                  <div className="flex flex-col items-center gap-2 text-ink-secondary">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-brand" />
                    <span className="text-sm font-medium text-ink">
                      Parsing {fileName || 'document'}...
                    </span>
                    <span className="text-xs text-ink-muted">
                      Running Document AI · Sarvam Vision
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="w-6 h-6 text-emerald-brand" />
                    <span className="text-sm font-medium text-ink">
                      {fileName ? `Replace ${fileName}` : 'Choose receipt image or PDF statement'}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      JPG, PNG, WebP or PDF · max 7 MB · never auto-saved
                    </span>
                  </div>
                )}
              </label>

              {error && (
                <div className="rounded-xl border border-crimson-brand/40 bg-crimson-soft/40 p-3 text-xs text-crimson-text">
                  {error}
                </div>
              )}

              {parsed && (
                <div className="rounded-2xl border border-line bg-canvas p-4 space-y-3">
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-text">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Extracted for review</span>
                    </span>
                    <span className="text-[10px] font-medium text-ink-muted">
                      {providerLabel}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <dt className="text-ink-muted">Merchant</dt>
                      <dd className="font-semibold text-ink truncate">
                        {parsed.document.merchant || parsed.document.description}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Amount</dt>
                      <dd className="font-semibold text-ink tabular-nums">
                        {formatMoney(parsed.document.amount, currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Date</dt>
                      <dd className="font-medium text-ink tabular-nums">{parsed.document.date}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Suggested Category</dt>
                      <dd className="font-medium text-ink">{parsed.document.category}</dd>
                    </div>
                  </dl>

                  {parsed.document.itemsSummary && (
                    <p className="text-[11px] text-ink-muted border-t border-line pt-2">
                      {parsed.document.itemsSummary}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={resetModal}
                      className="min-h-[38px] px-3.5 rounded-xl border border-line bg-surface hover:bg-surface-muted text-xs font-medium text-ink cursor-pointer"
                    >
                      Scan another
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onParsedReview(parsed.document);
                        setOpen(false);
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold cursor-pointer"
                    >
                      Review in Add Expense
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
