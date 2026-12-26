import { View } from 'react-native';
import { parseMessage, splitInline } from '../../../shared/markdown.ts';
import { useTheme } from '../theme/ThemeContext';
import { Divider, Txt } from './ui';

function Inline({ text }: { text: string }) {
  const { colors } = useTheme();
  return splitInline(text).map((part, index) =>
    part.style === 'plain' ? (
      part.text
    ) : (
      <Txt
        key={index}
        size={15}
        weight={part.style === 'bold' ? 'semibold' : 'medium'}
        style={part.style === 'code' ? { backgroundColor: colors.surfaceMuted } : undefined}
      >
        {part.text}
      </Txt>
    )
  );
}

/** Shows the simple formatting that AI replies use: headings, lists, bold and code. */
export function FormattedMessage({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {parseMessage(text).map((block, index) => {
        if (block.type === 'rule') return <Divider key={index} />;
        if (block.type !== 'list') {
          return (
            <Txt
              key={index}
              size={15}
              weight={block.type === 'heading' ? 'display' : 'regular'}
              accessibilityRole={block.type === 'heading' ? 'header' : undefined}
            >
              <Inline text={block.text} />
            </Txt>
          );
        }
        return (
          <View key={index} style={{ gap: 6 }}>
            {block.items.map((item, itemIndex) => (
              <View key={itemIndex} style={{ flexDirection: 'row', gap: 8 }}>
                <Txt size={15} weight="semibold" color={colors.emerald}>
                  {block.ordered ? `${itemIndex + 1}.` : '•'}
                </Txt>
                <Txt size={15} style={{ flex: 1 }}>
                  <Inline text={item} />
                </Txt>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
