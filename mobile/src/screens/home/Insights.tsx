import { useNavigation } from '@react-navigation/native';
import { RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { AIInsight } from '../../../../shared/types.ts';
import { Button, Card, ErrorText, SectionHeading, TextLink, Txt } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { postApi } from '../../services/api';
import { useTheme } from '../../theme/ThemeContext';

const TONE_LABELS: Record<AIInsight['tone'], string> = {
  positive: 'Progress',
  caution: 'Watch',
  tip: 'Suggestion',
};

export function Insights() {
  const { colors } = useTheme();
  const { state, finances, snapshot, isPreview, clearCount, saveInsights } = useApp();
  const navigation = useNavigation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedOnce = useRef(false);
  // A reply that arrives after signing out or clearing data belongs to the old account, so it is dropped.
  const liveClearCount = useRef<number | null>(clearCount);
  useEffect(() => {
    liveClearCount.current = clearCount;
    return () => {
      liveClearCount.current = null;
    };
  }, [clearCount]);
  const insights = state.savedInsights;
  const toneColors: Record<AIInsight['tone'], string> = {
    positive: colors.emeraldText,
    caution: colors.amberText,
    tip: colors.inkSecondary,
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await postApi<{ insights?: AIInsight[] }>('/api/insights', { snapshot });
      if (liveClearCount.current !== clearCount) return;
      saveInsights(Array.isArray(data.insights) ? data.insights : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get insights right now.');
    } finally {
      setLoading(false);
    }
  }, [snapshot, clearCount, saveInsights]);

  // Fetches once when the app opens, if there is something to describe.
  useEffect(() => {
    if (hasLoadedOnce.current || isPreview || insights.length > 0 || finances.monthTransactions.length === 0) return;
    hasLoadedOnce.current = true;
    void refresh();
  }, [finances.monthTransactions.length, insights.length, isPreview, refresh]);

  return (
    <Card>
      <SectionHeading
        title="AI insights"
        subtitle="What your numbers show"
        action={
          <Button
            label={insights.length > 0 ? 'Refresh' : 'Get insights'}
            tone="outline"
            small
            icon={RefreshCw}
            loading={loading}
            onPress={() => void refresh()}
          />
        }
      />
      {error && <ErrorText>{error}</ErrorText>}
      {insights.length === 0 && !error && (
        <Txt muted>{loading ? 'Looking at your income, spending and goals.' : 'Get three short notes about your month.'}</Txt>
      )}
      {insights.map((insight) => (
        <View key={insight.title} style={{ gap: 2 }}>
          <Txt size={12} weight="semibold" color={toneColors[insight.tone]}>
            {TONE_LABELS[insight.tone]}
          </Txt>
          <Txt weight="semibold">{insight.title}</Txt>
          <Txt color={colors.inkSecondary}>{insight.body}</Txt>
        </View>
      ))}
      <TextLink label="Ask the coach a question" onPress={() => navigation.navigate('Coach')} />
    </Card>
  );
}
