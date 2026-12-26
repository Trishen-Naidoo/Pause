import { AlertCircle, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { createId } from '../../../shared/actions.ts';
import { parseAmount } from '../../../shared/amount.ts';
import { daysUntilDate, formatMoney, formatShortDate, getTodayISO } from '../../../shared/finance.ts';
import type { SubscriptionItem } from '../../../shared/types.ts';
import { AmountField, DateField, Select, TextField, toOptions, type Option } from '../components/form';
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
import { useTheme } from '../theme/ThemeContext';

type Usage = SubscriptionItem['usageRating'];

const CATEGORIES = ['Entertainment', 'Music', 'Productivity', 'Health', 'Education', 'Other'];
const USAGE_OPTIONS: Option<Usage>[] = [
  { value: 'frequent', label: 'Frequent' },
  { value: 'occasional', label: 'Occasional' },
  { value: 'rarely', label: 'Rarely' },
];

function describeRenewal(date: string): string {
  const days = daysUntilDate(date);
  const when = days < 0 ? '' : days === 0 ? ' (today)' : ` (in ${days}d)`;
  return `Renews ${formatShortDate(date)}${when}`;
}

function SubscriptionCard({ sub, reconsider }: { sub: SubscriptionItem; reconsider: boolean }) {
  const { colors } = useTheme();
  const { state, saveSubscription, deleteSubscription } = useApp();

  function handleDelete() {
    if (Platform.OS === 'web') {
      deleteSubscription(sub.id);
      return;
    }
    Alert.alert('Delete this subscription?', `${sub.name} will only be removed from Pause.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteSubscription(sub.id) },
    ]);
  }

  return (
    <Card style={sub.active ? undefined : { opacity: 0.65 }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={16} weight="semibold">
            {sub.name}
          </Txt>
          {reconsider && (
            <Row style={{ gap: 4 }}>
              <AlertCircle size={14} color={colors.amberText} />
              <Txt size={12} weight="semibold" color={colors.amberText}>
                Worth reconsidering
              </Txt>
            </Row>
          )}
          <Txt size={12} muted>
            {sub.category} · {describeRenewal(sub.renewalDate)}
          </Txt>
          <Txt size={12} muted>
            Used: {USAGE_OPTIONS.find((o) => o.value === sub.usageRating)?.label.toLowerCase()}
          </Txt>
          {!!sub.notes && (
            <Txt size={13} color={colors.inkSecondary}>
              {sub.notes}
            </Txt>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Txt size={16} weight="bold">
            {formatMoney(sub.monthlyCost, state.currency)}/mo
          </Txt>
          <Txt size={12} muted>
            {formatMoney(sub.monthlyCost * 12, state.currency)}/yr
          </Txt>
        </View>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button
          label={sub.active ? 'Mark paused' : 'Resume'}
          tone="outline"
          small
          onPress={() => saveSubscription({ ...sub, active: !sub.active }, true)}
        />
        <IconButton icon={Trash2} label={`Delete ${sub.name}`} onPress={handleDelete} />
      </Row>
    </Card>
  );
}

function NewSubscriptionForm() {
  const { state, saveSubscription } = useApp();
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');
  const [renewalDate, setRenewalDate] = useState(getTodayISO);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [usageRating, setUsageRating] = useState<Usage>('occasional');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleAdd() {
    const monthlyCost = parseAmount(cost);
    if (!name.trim()) {
      setError('Enter a subscription name.');
      return;
    }
    if (!Number.isFinite(monthlyCost) || monthlyCost <= 0) {
      setError('Enter a monthly cost greater than zero.');
      return;
    }
    setError(null);
    saveSubscription(
      {
        id: createId('sub'),
        name: name.trim().slice(0, 80),
        monthlyCost: Math.round(monthlyCost * 100) / 100,
        renewalDate,
        category,
        active: true,
        usageRating,
        notes: notes.trim().slice(0, 160),
      },
      false
    );
    setName('');
    setCost('');
    setNotes('');
  }

  return (
    <Card>
      <SectionHeading title="Add a recurring payment" />
      <TextField label="Name" value={name} onChangeText={setName} placeholder="e.g. Music plan" maxLength={80} />
      <Row style={{ alignItems: 'flex-start' }}>
        <AmountField label={`Monthly (${state.currency})`} value={cost} onChangeText={setCost} style={{ flex: 1 }} />
        <DateField label="Next renewal" value={renewalDate} onChange={setRenewalDate} style={{ flex: 1 }} />
      </Row>
      <Row style={{ alignItems: 'flex-start' }}>
        <Select
          label="Category"
          value={category}
          options={toOptions(CATEGORIES)}
          onChange={setCategory}
          style={{ flex: 1 }}
        />
        <Select
          label="How often used?"
          value={usageRating}
          options={USAGE_OPTIONS}
          onChange={setUsageRating}
          style={{ flex: 1 }}
        />
      </Row>
      <TextField
        label="Notes (optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Compare with the student rate"
        maxLength={160}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Add subscription" icon={Plus} onPress={handleAdd} />
    </Card>
  );
}

export function SubscriptionsScreen() {
  const { colors } = useTheme();
  const { state, finances } = useApp();
  const money = (n: number) => formatMoney(n, state.currency);
  const reconsiderIds = new Set(finances.reconsiderSubscriptions.map((s) => s.id));
  const possibleSaving = finances.reconsiderSubscriptions.reduce((sum, s) => sum + s.monthlyCost * 12, 0);

  return (
    <Screen>
      <PageTitle title="Subscriptions" subtitle="Track recurring payments and spot ones you could drop." />
      <Card background={colors.navy} border={colors.navy}>
        <View>
          <Txt size={13} color={colors.navyMuted}>
            Total yearly cost
          </Txt>
          <Txt size={28} weight="display" color={colors.navyText}>
            {money(finances.yearlySubscriptionsTotal)}
          </Txt>
          <Txt size={13} color={colors.navyMuted}>
            {money(finances.monthlySubscriptionsTotal)} a month across {finances.activeSubscriptions.length} active
          </Txt>
        </View>
      </Card>
      <Card>
        <Row style={{ alignItems: 'flex-start' }}>
          <Stat
            label="Worth reconsidering"
            value={String(finances.reconsiderSubscriptions.length)}
            color={colors.amberText}
          />
          <Stat label="You could save" value={`${money(possibleSaving)}/yr`} />
        </Row>
      </Card>
      {state.subscriptions.length === 0 ? (
        <Card>
          <EmptyNote>No subscriptions yet. Add your first one below.</EmptyNote>
        </Card>
      ) : (
        state.subscriptions.map((sub) => (
          <SubscriptionCard key={sub.id} sub={sub} reconsider={reconsiderIds.has(sub.id)} />
        ))
      )}
      <NewSubscriptionForm />
    </Screen>
  );
}
