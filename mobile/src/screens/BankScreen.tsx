import { Check, Landmark, RefreshCw, Unlink } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { BankInstitution, BankReviewItem } from '../../../shared/bank.ts';
import { formatMoney, formatShortDate } from '../../../shared/finance.ts';
import { Button, Card, EmptyNote, ErrorText, PageTitle, Row, Screen, SectionHeading, Txt } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useBank } from '../context/useBank';
import { useTheme } from '../theme/ThemeContext';

function PrivacyCard() {
  return (
    <Card>
      <SectionHeading title="What Pause reads" />
      <Txt>The date, amount and description of each payment, from the start of this month.</Txt>
      <Txt>Pause never asks for your card number, PIN or bank password, and it cannot move money.</Txt>
      <Txt>The AI sees amounts, dates and categories. It never sees payment descriptions.</Txt>
    </Card>
  );
}

interface BankListProps {
  institutions: BankInstitution[];
  loading: boolean;
  onConnect: (institution: BankInstitution) => void;
}

function BankList({ institutions, loading, onConnect }: BankListProps) {
  const { colors } = useTheme();
  const { state } = useApp();
  const available = institutions.filter((bank) => bank.currencies.includes(state.currency));
  return (
    <Card>
      <SectionHeading title="Choose your bank" subtitle={`Accounts in ${state.currency}`} />
      {loading && <ActivityIndicator color={colors.emerald} />}
      {!loading && institutions.length > 0 && available.length === 0 && (
        <EmptyNote>
          {`No bank supports ${state.currency} yet. Bank linking works with Indian and Mauritian rupees. You can change your currency in Settings.`}
        </EmptyNote>
      )}
      {available.map((bank) => (
        <Row key={bank.id}>
          <Landmark size={18} color={colors.emerald} />
          <View style={{ flex: 1 }}>
            <Txt weight="medium">{bank.name}</Txt>
            {bank.isDemo && (
              <Txt size={12} color={colors.amberText}>
                Made-up data for testing
              </Txt>
            )}
          </View>
          <Button label="Link" small disabled={loading} onPress={() => onConnect(bank)} />
        </Row>
      ))}
    </Card>
  );
}

interface ReviewRowProps {
  item: BankReviewItem;
  chosen: boolean;
  onToggle: () => void;
}

function ReviewRow({ item: { transaction: tx, likelyDuplicateOf }, chosen, onToggle }: ReviewRowProps) {
  const { colors } = useTheme();
  const { state } = useApp();
  const amount = `${tx.type === 'income' ? '+' : '-'}${formatMoney(tx.amount, state.currency)}`;
  const warning = likelyDuplicateOf === null ? null : `Looks like “${likelyDuplicateOf}”, which you already added`;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={[tx.description, amount, formatShortDate(tx.date), warning].filter(Boolean).join(', ')}
      onPress={onToggle}
      style={styles.row}
    >
      <View
        style={[
          styles.box,
          { borderColor: chosen ? colors.emerald : colors.inkMuted },
          chosen && { backgroundColor: colors.emerald },
        ]}
      >
        {chosen && <Check size={14} color={colors.onAccent} />}
      </View>
      <View style={{ flex: 1 }}>
        <Txt weight="medium">{tx.description}</Txt>
        <Txt size={12} muted>
          {formatShortDate(tx.date)} · {tx.category}
        </Txt>
        {warning && (
          <Txt size={12} color={colors.amberText}>
            {warning}
          </Txt>
        )}
      </View>
      <Txt weight="semibold" color={tx.type === 'income' ? colors.emerald : colors.ink}>
        {amount}
      </Txt>
    </Pressable>
  );
}

interface ReviewCardProps {
  review: BankReviewItem[];
  onFinish: (chosenIds: ReadonlySet<string>) => void;
}

function ReviewCard({ review, onFinish }: ReviewCardProps) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());

  // Payments the user seems to have added by hand start unticked, so nothing is counted twice.
  useEffect(() => {
    setChosen(new Set(review.filter((item) => item.likelyDuplicateOf === null).map((item) => item.transaction.id)));
  }, [review]);

  const toggle = (id: string) =>
    setChosen((prev) => (prev.has(id) ? new Set([...prev].filter((x) => x !== id)) : new Set([...prev, id])));

  if (review.length === 0) {
    return (
      <Card>
        <EmptyNote>You are up to date. There are no new payments to add.</EmptyNote>
      </Card>
    );
  }
  return (
    <Card>
      <SectionHeading
        title="Check new payments"
        subtitle="Ticked payments are added to Pause and change your balances. The rest are not shown again."
      />
      <View>
        {review.map((item) => (
          <ReviewRow
            key={item.transaction.id}
            item={item}
            chosen={chosen.has(item.transaction.id)}
            onToggle={() => toggle(item.transaction.id)}
          />
        ))}
      </View>
      <Button
        label={chosen.size > 0 ? `Add ${chosen.size} to Pause` : 'Skip all of these'}
        onPress={() => onFinish(chosen)}
      />
    </Card>
  );
}

export function BankScreen() {
  const { colors } = useTheme();
  const { state } = useApp();
  const { link, institutions, review, loading, error, connect, disconnect, check, finishReview } = useBank();
  const currencyChanged = link !== null && link.currency !== state.currency;

  return (
    <Screen>
      <PageTitle title="Bank account" subtitle="Bring in card and account payments instead of typing them." />
      {link ? (
        <Card>
          <Row>
            <Landmark size={20} color={colors.emerald} />
            <View style={{ flex: 1 }}>
              <Txt size={16} weight="semibold">
                {link.institution.name}
              </Txt>
              <Txt size={12} color={link.institution.isDemo ? colors.amberText : colors.inkSecondary}>
                {link.institution.isDemo ? 'Made-up data for testing' : 'Linked on this phone'}
              </Txt>
            </View>
          </Row>
          {currencyChanged && (
            <ErrorText>
              {`This account uses ${link.currency}, but Pause is set to ${state.currency}. Change your currency back, or unlink this account.`}
            </ErrorText>
          )}
          <Row>
            <Button
              label="Check for payments"
              icon={RefreshCw}
              loading={loading}
              disabled={currencyChanged}
              onPress={() => void check()}
              style={{ flex: 1 }}
            />
            <Button
              label="Unlink"
              tone="outline"
              icon={Unlink}
              disabled={loading}
              onPress={() => void disconnect()}
            />
          </Row>
          <Txt size={12} muted>
            Unlinking keeps the payments you already added.
          </Txt>
        </Card>
      ) : (
        <BankList institutions={institutions} loading={loading} onConnect={(bank) => void connect(bank)} />
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {link && review && !currencyChanged && (
        <ReviewCard review={review} onFinish={(chosenIds) => void finishReview(chosenIds)} />
      )}
      <PrivacyCard />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
