import { useNavigation } from '@react-navigation/native';
import { Clock, ShieldAlert, ShieldCheck, Sparkles, Trash2, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseAmount } from '../../../shared/amount.ts';
import { formatCountdown, formatMoney } from '../../../shared/finance.ts';
import { buildPurchaseReply, type PurchaseReply } from '../../../shared/purchase.ts';
import type { BeforeYouBuyResult, Verdict, WaitingItem } from '../../../shared/types.ts';
import { AmountField, Segmented, TextField, type Option } from '../components/form';
import {
  Button,
  Card,
  EmptyNote,
  ErrorText,
  IconButton,
  PageTitle,
  Row,
  Screen,
  SectionHeading,
  Stat,
  Txt,
} from '../components/ui';
import { useApp } from '../context/AppContext';
import { postApi } from '../services/api';
import type { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';

type Need = 'want' | 'essential';

const NEED_OPTIONS: Option<Need>[] = [
  { value: 'want', label: 'Non-essential' },
  { value: 'essential', label: 'Essential' },
];
const COUNTDOWN_REFRESH_MS = 30_000;
const WAIT_MS = 24 * 60 * 60 * 1000;
const MAX_PRICE = 100_000_000;

function getVerdictStyle(verdict: Verdict, colors: Palette) {
  const styles: Record<Verdict, { background: string; border: string; text: string; label: string; icon: LucideIcon }> = {
    affordable: {
      background: colors.emeraldSoft,
      border: colors.emerald,
      text: colors.emeraldText,
      label: 'Affordable',
      icon: ShieldCheck,
    },
    wait: {
      background: colors.amberSoft,
      border: colors.amber,
      text: colors.amberText,
      label: 'Consider waiting',
      icon: Clock,
    },
    not_recommended: {
      background: colors.crimsonSoft,
      border: colors.crimson,
      text: colors.crimsonText,
      label: 'Not recommended right now',
      icon: ShieldAlert,
    },
  };
  return styles[verdict];
}

function ResultCard({ result, onDone }: { result: BeforeYouBuyResult; onDone: () => void }) {
  const { colors } = useTheme();
  const { state, skipAndSave, addToWaiting, buyNow } = useApp();
  const navigation = useNavigation();
  const verdict = getVerdictStyle(result.verdict, colors);
  const money = (n: number) => formatMoney(n, state.currency);
  const decide = (action: () => void) => () => {
    action();
    onDone();
  };

  return (
    <Card background={verdict.background} border={verdict.border}>
      <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
        <Row>
          <verdict.icon size={18} color={verdict.text} />
          <Txt weight="bold" color={verdict.text}>
            {verdict.label}
          </Txt>
        </Row>
        <Txt size={20} weight="display">
          {result.item}, {money(result.price)}
        </Txt>
        <Txt size={15}>{result.explanation}</Txt>
      </View>
      <Row style={{ alignItems: 'flex-start' }}>
        <Stat label="Allowance cost" value={`${result.daysOfAllowance} days`} />
        <Stat
          label="Personal left"
          value={money(result.remainingPersonalAfter)}
          color={result.remainingPersonalAfter < 0 ? colors.crimsonText : undefined}
        />
        <Stat label="Time to save" value={`~${result.weeksToSave} wks`} />
      </Row>
      <View>
        <Txt size={13} weight="semibold" color={colors.emeraldText}>
          Savings plan
        </Txt>
        <Txt color={colors.inkSecondary}>{result.savingsPlan}</Txt>
      </View>
      {result.source === 'local' && (
        <Txt size={12} color={colors.inkSecondary}>
          Worked out by Pause. The AI explanation is not available right now.
        </Txt>
      )}
      <Button label="Skip and save" onPress={decide(() => skipAndSave(result.item, result.price))} />
      <Row>
        <Button label="Wait 24 hours" tone="dark" onPress={decide(() => addToWaiting(result))} style={{ flex: 1 }} />
        <Button
          label="Buy anyway"
          tone="outline"
          onPress={decide(() => buyNow(result.item, result.price, result.essential))}
          style={{ flex: 1 }}
        />
      </Row>
      <Button
        label="Ask the coach for a savings plan"
        tone="outline"
        icon={Sparkles}
        onPress={() =>
          navigation.navigate('Coach', {
            requestId: Date.now(),
            question: `I want to buy something worth ${money(result.price)}. It is ${result.essential ? 'essential' : 'non-essential'}. Can you build me a realistic savings plan that protects my existing goals and monthly budget?`,
          })
        }
      />
    </Card>
  );
}

function WaitingRow({ item, now }: { item: WaitingItem; now: number }) {
  const { colors } = useTheme();
  const { state, skipAndSave, buyNow, removeWaiting } = useApp();
  return (
    <View style={[styles.waiting, { borderTopColor: colors.line }]}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt size={15} weight="semibold">
            {item.item}
          </Txt>
          <Txt size={12} weight="medium" color={colors.amberText}>
            {formatCountdown(Math.min(item.unlockAt - now, WAIT_MS))}
          </Txt>
        </View>
        <Txt weight="bold">{formatMoney(item.price, state.currency)}</Txt>
      </Row>
      <Txt size={13} color={colors.inkSecondary}>
        {item.reason}
      </Txt>
      <Row>
        <Button label="Skip and save" small onPress={() => skipAndSave(item.item, item.price, item.id)} />
        <Button
          label="Buy"
          small
          tone="outline"
          onPress={() => buyNow(item.item, item.price, item.essential, item.id)}
        />
        <View style={{ marginLeft: 'auto' }}>
          <IconButton icon={Trash2} label={`Remove ${item.item}`} onPress={() => removeWaiting(item.id)} />
        </View>
      </Row>
    </View>
  );
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), COUNTDOWN_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function CheckScreen() {
  const { state, snapshot } = useApp();
  const now = useNow();
  const [item, setItem] = useState('');
  const [price, setPrice] = useState('');
  const [need, setNeed] = useState<Need>('want');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BeforeYouBuyResult | null>(null);

  async function handleCheck() {
    const name = item.trim();
    const amount = parseAmount(price);
    if (!name) {
      setError('Enter an item name.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_PRICE) {
      setError('Enter a valid price greater than zero.');
      return;
    }
    setError(null);
    setLoading(true);
    const essential = need === 'essential';
    // The item name stays on the phone. Without AI, Pause's own answer has the same verdict and numbers.
    const reply = await postApi<PurchaseReply>('/api/before-you-buy', { snapshot, price: amount, essential }).catch(
      () => buildPurchaseReply(snapshot, amount, essential)
    );
    setResult({ ...reply, item: name });
    setLoading(false);
  }

  return (
    <Screen>
      <PageTitle title="Before You Buy" subtitle="Pause and see what a purchase does to your budget and goals." />
      <Card>
        <TextField
          label="What are you thinking of buying?"
          value={item}
          onChangeText={setItem}
          placeholder="e.g. Wireless headphones"
          maxLength={140}
        />
        <AmountField label={`Price (${state.currency})`} value={price} onChangeText={setPrice} />
        <Segmented label="Is it essential?" value={need} options={NEED_OPTIONS} onChange={setNeed} />
        {error && <ErrorText>{error}</ErrorText>}
        <Button label={loading ? 'Checking' : 'Check purchase'} loading={loading} onPress={() => void handleCheck()} />
      </Card>

      {result && <ResultCard result={result} onDone={() => setResult(null)} />}

      <Card>
        <SectionHeading
          title="24-hour cooling-off list"
          subtitle="Items waiting for a clearer head"
          action={<Txt weight="semibold">{state.waiting.length}</Txt>}
        />
        {state.waiting.length === 0 ? (
          <EmptyNote>Nothing is cooling off. Choose “Wait 24 hours” after a check to add something.</EmptyNote>
        ) : (
          state.waiting.map((waiting) => <WaitingRow key={waiting.id} item={waiting} now={now} />)
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  waiting: { gap: 8, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
});
