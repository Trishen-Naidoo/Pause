import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useHeaderHeight } from '@react-navigation/elements';
import { MessageSquare, Plus, Send, Sparkles, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { formatMoney } from '../../../shared/finance.ts';
import type { ChatMessage, CoachChatThread, FinancialSnapshotPayload } from '../../../shared/types.ts';
import { FormattedMessage } from '../components/FormattedMessage';
import { Sheet } from '../components/Sheet';
import { Button, EmptyNote, ErrorText, fontFamilies, IconButton, Row, Txt } from '../components/ui';
import { useCoachChats } from '../context/useCoachChats';
import { useApp } from '../context/AppContext';
import type { RootTabParams } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';

const SUGGESTED_QUESTIONS = [
  'How can I save more money?',
  'Where am I spending the most?',
  'Can I afford a big purchase right now?',
  'How can I reach my savings goal faster?',
  'Analyse my spending habits.',
  'Give me a financial plan for the next 30 days.',
];
const MAX_QUESTION_LENGTH = 800;

function getWelcomeText(snapshot: FinancialSnapshotPayload): string {
  const money = (n: number) => formatMoney(n, snapshot.currency);
  return `Hi! You have **${money(snapshot.totalBalance)}** available, a **${money(snapshot.dailyAllowance)}** daily allowance and a **${snapshot.monthlySavingsRate}%** savings rate.\n\nAsk me about your spending, goals, or something you want to buy.`;
}

function formatChatTime(ms: number): string {
  const date = new Date(ms);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function Bubble({ role, text }: Pick<ChatMessage, 'role' | 'text'>) {
  const { colors } = useTheme();
  if (role === 'user') {
    return (
      <View style={[styles.bubble, { alignSelf: 'flex-end', backgroundColor: colors.navy, borderColor: colors.navy }]}>
        <Txt size={15} color={colors.navyText} selectable>
          {text}
        </Txt>
      </View>
    );
  }
  return (
    <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Row style={{ gap: 6 }}>
        <Sparkles size={12} color={colors.emeraldText} />
        <Txt size={12} weight="semibold" color={colors.emeraldText}>
          Pause coach
        </Txt>
      </Row>
      <FormattedMessage text={text} />
    </View>
  );
}

interface ChatListProps {
  chats: CoachChatThread[];
  activeId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

function ChatList({ chats, activeId, loading, onSelect, onDelete }: ChatListProps) {
  const { colors } = useTheme();
  if (loading) return <ActivityIndicator color={colors.emerald} style={{ paddingVertical: 24 }} />;
  if (chats.length === 0) return <EmptyNote>No saved chats yet. Ask a question to start one.</EmptyNote>;
  return (
    <View style={{ gap: 6 }}>
      {chats.map((chat) => {
        const questions = chat.messages.filter((m) => m.role === 'user').length;
        return (
          <View
            key={chat.id}
            style={[styles.chatRow, { backgroundColor: chat.id === activeId ? colors.emeraldSoft : colors.canvas }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: chat.id === activeId }}
              onPress={() => onSelect(chat.id)}
              style={{ flex: 1, paddingVertical: 10 }}
            >
              <Txt weight="semibold" numberOfLines={1}>
                {chat.title}
              </Txt>
              <Txt size={12} muted>
                {formatChatTime(chat.updatedAt)} · {questions} {questions === 1 ? 'question' : 'questions'}
              </Txt>
            </Pressable>
            <IconButton icon={Trash2} label={`Delete chat ${chat.title}`} onPress={() => onDelete(chat.id)} />
          </View>
        );
      })}
    </View>
  );
}

export function CoachScreen({ route }: BottomTabScreenProps<RootTabParams, 'Coach'>) {
  const { colors, mode } = useTheme();
  const { snapshot } = useApp();
  const chat = useCoachChats();
  const headerHeight = useHeaderHeight();
  const [input, setInput] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const handledRequest = useRef<number | null>(null);
  const request = route.params;

  // Asks a question sent from another screen, such as Before You Buy, in a new chat.
  useEffect(() => {
    if (!request || handledRequest.current === request.requestId) return;
    handledRequest.current = request.requestId;
    if (chat.sending) setInput(request.question);
    else void chat.send(request.question, { newChat: true });
  }, [request, chat]);

  function handleSend(text: string) {
    if (!text.trim() || chat.sending) return;
    setInput('');
    void chat.send(text);
  }

  const canSend = input.trim().length > 0 && !chat.sending;
  return (
    <KeyboardAvoidingView
      style={[styles.fill, { backgroundColor: colors.canvas }]}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      <Row style={styles.titleBar}>
        <Txt size={16} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>
          {chat.active?.title ?? 'New chat'}
        </Txt>
        <Button
          label={chat.chats.length > 0 ? `Chats (${chat.chats.length})` : 'Chats'}
          tone="outline"
          small
          icon={MessageSquare}
          onPress={() => setListOpen(true)}
        />
        {chat.active && (
          <Button label="New" tone="outline" small icon={Plus} disabled={chat.sending} onPress={chat.startNew} />
        )}
      </Row>

      <ScrollView
        ref={scrollRef}
        style={styles.fill}
        contentContainerStyle={styles.messages}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        <Bubble role="assistant" text={getWelcomeText(snapshot)} />
        <Txt size={12} muted>
          The coach uses Sarvam AI, with Google Gemini as backup. It sees your amounts, dates and categories. Anything
          you type is sent as written, so leave out names and account details.
        </Txt>
        {chat.active?.messages
          .filter((m) => m.id !== 'welcome')
          .map((message) => <Bubble key={message.id} role={message.role} text={message.text} />)}
        {chat.sending && (
          <Row>
            <ActivityIndicator color={colors.emerald} />
            <Txt color={colors.inkSecondary}>Looking at your numbers</Txt>
          </Row>
        )}
        {chat.error && <ErrorText>{chat.error}</ErrorText>}
      </ScrollView>

      <View style={{ backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.suggestions}
          keyboardShouldPersistTaps="handled"
        >
          {SUGGESTED_QUESTIONS.map((question) => (
            <Button
              key={question}
              label={question}
              tone="outline"
              small
              disabled={chat.sending}
              onPress={() => handleSend(question)}
            />
          ))}
        </ScrollView>
        <View style={styles.inputBar}>
          <TextInput
            accessibilityLabel="Your question"
            value={input}
            onChangeText={setInput}
            maxLength={MAX_QUESTION_LENGTH}
            multiline
            placeholder="Ask about your budget or goals"
            placeholderTextColor={colors.inkMuted}
            keyboardAppearance={mode}
            style={[
              styles.input,
              { color: colors.ink, backgroundColor: colors.canvas, borderColor: colors.line },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={() => handleSend(input)}
            style={[styles.send, { backgroundColor: colors.emerald, opacity: canSend ? 1 : 0.5 }]}
          >
            <Send size={18} color={colors.onAccent} />
          </Pressable>
        </View>
        <Txt size={12} muted style={{ textAlign: 'center', paddingBottom: 8 }}>
          AI can make mistakes. You make every decision.
        </Txt>
      </View>

      <Sheet title="Your chats" visible={listOpen} onClose={() => setListOpen(false)}>
        <ChatList
          chats={chat.chats}
          activeId={chat.active?.id ?? null}
          loading={chat.loading}
          onSelect={(id) => {
            chat.select(id);
            setListOpen(false);
          }}
          onDelete={chat.remove}
        />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  titleBar: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  messages: { padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  bubble: {
    maxWidth: '90%',
    alignSelf: 'flex-start',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  suggestions: { paddingHorizontal: 12, paddingTop: 10, gap: 8 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12 },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    fontFamily: fontFamilies.regular,
  },
  send: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chatRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingLeft: 14 },
});
