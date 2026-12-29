import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Loader2,
  Receipt,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type CurrencyCode,
  type DebitAccount,
  type PaymentMethod,
  type ScannedReceipt,
  type Transaction,
  type TransactionCategory,
} from '../types.ts';
import { formatMoney, getTodayISO } from '../utils/finance.ts';
import { postApi } from '../utils/api.ts';

interface ReceiptScannerModalProps {
  open: boolean;
  currency: CurrencyCode;
  accountBalances: {
    personal: number;
    savings: number;
    emergency: number;
  };
  onClose: () => void;
  onSaveExpense: (tx: Transaction) => void;
}

const MAX_UPLOAD_EDGE = 1600;

async function prepareImagePayload(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load that image file.'));
      el.src = objectUrl;
    });

    const ratio = Math.min(1, MAX_UPLOAD_EDGE / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not prepare image preview.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outMime: 'image/jpeg' | 'image/png' | 'image/webp' =
      file.type === 'image/png' && file.size < 2_500_000 ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(outMime, 0.86);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) {
      throw new Error('Could not encode receipt photo.');
    }
    return { dataUrl, base64, mimeType: outMime };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ReceiptScannerModal({
  open,
  currency,
  accountBalances,
  onClose,
  onSaveExpense,
}: ReceiptScannerModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [itemsSummary, setItemsSummary] = useState<string | null>(null);
  const [scanReady, setScanReady] = useState(false);

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [category, setCategory] = useState<TransactionCategory>('Food');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');
  const [debitAccount, setDebitAccount] = useState<DebitAccount>('personal');
  const [formError, setFormError] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  function resetAll() {
    setPreviewUrl(null);
    setScanning(false);
    setScanError(null);
    setItemsSummary(null);
    setScanReady(false);
    setDescription('');
    setAmount('');
    setDate(getTodayISO());
    setCategory('Food');
    setPaymentMethod('Card');
    setDebitAccount('personal');
    setFormError(null);
  }

  function handleClose() {
    if (scanning) return;
    resetAll();
    onClose();
  }

  async function processFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || scanning) return;

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      setScanError('Please upload a JPG, PNG, or WebP receipt image.');
      return;
    }

    setScanError(null);
    setFormError(null);
    setScanning(true);

    try {
      const prepared = await prepareImagePayload(file);
      setPreviewUrl(prepared.dataUrl);

      const data = await postApi<{ receipt?: ScannedReceipt }>(
        '/api/receipts/scan',
        {
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
          currency,
        },
        60_000
      );

      const r = data.receipt;
      if (!r) {
        throw new Error('Could not read details from that receipt.');
      }

      setDescription(r.description || r.merchant || 'Receipt expense');
      setAmount(r.amount > 0 ? String(r.amount) : '');
      setDate(r.date || getTodayISO());
      setCategory(EXPENSE_CATEGORIES.includes(r.category) ? r.category : 'Other');
      setPaymentMethod(PAYMENT_METHODS.includes(r.paymentMethod) ? r.paymentMethod : 'Card');
      setItemsSummary(r.itemsSummary ?? null);
      setScanReady(true);
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'Could not scan that receipt. Try a clearer photo or fill in manually below.'
      );
      setScanReady(true);
    } finally {
      setScanning(false);
    }
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const trimmed = description.trim();
    const num = Number(amount);

    if (!trimmed) {
      setFormError('Enter a short description or store name.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setFormError('Enter a valid receipt total greater than zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setFormError('Enter a valid date.');
      return;
    }

    const tx: Transaction = {
      id: `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'expense',
      category,
      amount: Math.round(num * 100) / 100,
      description: trimmed.slice(0, 160),
      date,
      paymentMethod,
      debitAccount,
      createdAt: Date.now(),
    };

    onSaveExpense(tx);
    resetAll();
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan receipt"
      className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-surface border border-line p-4 sm:p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
              <ScanLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-ink">Scan receipt</h2>
              <p className="text-xs text-ink-muted">
                Capture or upload a receipt photo to extract and log your expense.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={scanning}
            aria-label="Close receipt scanner"
            className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-surface-muted inline-flex items-center justify-center text-ink-muted cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void processFile(e)}
          className="hidden"
          aria-label="Upload receipt image"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void processFile(e)}
          className="hidden"
          aria-label="Take photo of receipt"
        />

        {/* Capture / upload controls + Preview */}
        {!previewUrl ? (
          <div className="rounded-2xl border-2 border-dashed border-line bg-canvas/70 p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-soft text-emerald-brand mx-auto flex items-center justify-center">
              <Receipt className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">
                Add a photo of your store, cafe, or bill receipt
              </p>
              <p className="text-xs text-ink-muted">
                Supports JPG, PNG, and WebP photos — merchant, amount, date, and category are filled automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={scanning}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Take photo</span>
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                disabled={scanning}
                className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:border-emerald-brand text-sm font-medium text-ink inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>Upload image</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden border border-line bg-canvas max-h-48 flex items-center justify-center">
              <img
                src={previewUrl}
                alt="Uploaded receipt preview"
                className="max-h-48 w-auto object-contain"
              />
              {scanning && (
                <div className="absolute inset-0 bg-navy-950/60 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-white px-4 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-brand" />
                  <p className="text-xs font-medium">Reading receipt details with Sarvam...</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-muted">
                {scanning ? 'Extracting merchant & total...' : 'Preview ready'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={scanning}
                  className="min-h-[34px] px-2.5 rounded-lg border border-line bg-canvas hover:border-emerald-brand text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={scanning}
                  className="min-h-[34px] px-2.5 rounded-lg border border-line bg-canvas hover:border-emerald-brand text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose another</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {scanError && (
          <p role="alert" className="text-xs text-amber-text bg-amber-soft rounded-xl px-3.5 py-2.5">
            {scanError}
          </p>
        )}

        {scanReady && !scanning && (
          <form onSubmit={handleSave} className="space-y-4 pt-1 border-t border-line">
            {itemsSummary && (
              <div className="rounded-xl bg-emerald-soft/60 border border-emerald-brand/25 px-3 py-2 text-xs text-ink">
                <span className="font-semibold text-emerald-text">Detected items: </span>
                <span>{itemsSummary}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Merchant / Description
              </label>
              <input
                type="text"
                maxLength={160}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Winners Supermarket groceries"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink focus:border-emerald-brand"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Total ({currency})
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink tabular-nums focus:border-emerald-brand"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink focus:border-emerald-brand"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Payment method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Debit from account
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'personal', label: 'Personal', balance: accountBalances.personal },
                    { id: 'savings', label: 'Total savings account', balance: accountBalances.savings },
                    { id: 'emergency', label: 'Emergency', balance: accountBalances.emergency },
                  ] as const
                ).map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setDebitAccount(acc.id)}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      debitAccount === acc.id
                        ? 'border-emerald-brand bg-emerald-soft text-emerald-text'
                        : 'border-line bg-canvas text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-tight">{acc.label}</p>
                    <p className="text-[11px] tabular-nums opacity-85 mt-0.5">
                      {formatMoney(acc.balance, currency)}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-crimson-text bg-crimson-soft rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[42px] px-4 rounded-xl border border-line text-sm font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Save expense</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
