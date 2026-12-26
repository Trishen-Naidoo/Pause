import { Download, LogOut, RotateCcw } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CURRENCIES } from '../../../shared/types.ts';
import { Segmented, type Option } from '../components/form';
import { Button, Card, Divider, PageTitle, Row, Screen, SectionHeading, Txt } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { shareTransactions } from '../services/csvExport';
import { useTheme, type ThemeMode } from '../theme/ThemeContext';

const THEME_OPTIONS: Option<ThemeMode>[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function ClearData() {
  const { clearAll } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);

  async function handleClear() {
    setClearing(true);
    await clearAll();
    setClearing(false);
    setConfirming(false);
  }

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading
        title="Clear all data"
        subtitle="Removes every transaction, goal, subscription and chat. This cannot be undone."
      />
      {confirming ? (
        <Row>
          <Button
            label="Cancel"
            tone="outline"
            disabled={clearing}
            onPress={() => setConfirming(false)}
            style={{ flex: 1 }}
          />
          <Button
            label="Clear everything"
            tone="danger"
            loading={clearing}
            onPress={() => void handleClear()}
            style={{ flex: 1 }}
          />
        </Row>
      ) : (
        <Button label="Clear data" tone="dangerSoft" icon={RotateCcw} onPress={() => setConfirming(true)} />
      )}
    </View>
  );
}

export function SettingsScreen() {
  const { mode, setMode } = useTheme();
  const { state, user, changeCurrency, signOut } = useApp();
  const showToast = useToast();
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      await shareTransactions(state);
    } catch {
      showToast('Could not export your transactions. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <PageTitle title="Settings" subtitle="Manage your account, currency and data." />
      <Card>
        <SectionHeading title="Account" subtitle="Your records are saved privately to your Google account." />
        {user && (
          <View>
            <Txt weight="medium">{user.name ?? user.email}</Txt>
            {user.name && user.email && (
              <Txt size={13} muted>
                {user.email}
              </Txt>
            )}
          </View>
        )}
        <Button
          label="Sign out"
          tone="outline"
          icon={LogOut}
          onPress={() => void signOut()}
        />
      </Card>
      <Card>
        <SectionHeading title="Appearance" subtitle="Only changes this device." />
        <Segmented label="Appearance" value={mode} options={THEME_OPTIONS} onChange={setMode} />
      </Card>
      <Card>
        <SectionHeading title="Currency" subtitle="Changes the symbol. Amounts are not converted." />
        <View style={styles.currencies}>
          {CURRENCIES.map((currency) => (
            <Button
              key={currency.code}
              label={`${currency.symbol} ${currency.code}`}
              tone={currency.code === state.currency ? 'primary' : 'outline'}
              onPress={() => changeCurrency(currency.code)}
              style={styles.currency}
            />
          ))}
        </View>
      </Card>
      <Card>
        <SectionHeading title="Export transactions" subtitle="Save or share your history as a CSV file." />
        <Button
          label="Export CSV"
          tone="outline"
          icon={Download}
          loading={exporting}
          onPress={() => void handleExport()}
        />
        <Divider />
        <ClearData />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  currencies: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  currency: { flexGrow: 1, flexBasis: '30%' },
});
