import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { Txt } from './ui';

interface ChallengesProps {
  /** Shows what each challenge involves, or only its reward. */
  detail: 'description' | 'rewardLabel';
}

export function Challenges({ detail }: ChallengesProps) {
  const { colors } = useTheme();
  const { state, toggleChallenge } = useApp();
  return (
    <View>
      {state.gamification.challenges.map((challenge) => (
        <Pressable
          key={challenge.id}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: challenge.completed }}
          accessibilityLabel={challenge.title}
          accessibilityHint={challenge[detail]}
          onPress={() => toggleChallenge(challenge.id)}
          style={styles.item}
        >
          <View
            style={[
              styles.box,
              {
                borderColor: challenge.completed ? colors.emerald : colors.inkMuted,
                backgroundColor: challenge.completed ? colors.emerald : 'transparent',
              },
            ]}
          >
            {challenge.completed && <Check size={14} color={colors.onAccent} />}
          </View>
          <View style={{ flex: 1 }}>
            <Txt
              weight="medium"
              muted={challenge.completed}
              style={challenge.completed ? { textDecorationLine: 'line-through' } : undefined}
            >
              {challenge.title}
            </Txt>
            <Txt size={12} muted>
              {challenge[detail]}
            </Txt>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', gap: 12, minHeight: 44, paddingVertical: 8 },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
