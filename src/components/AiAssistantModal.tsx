import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useBudget } from '../context/BudgetContext';
import { useAuth } from '../context/AuthContext';
import { M3Elevation, M3Shape } from '../theme';
import {
  AI_MODEL_NAME,
  AiActionBadge,
  JustBudgetAiSession,
} from '../services/aiAssistant';

interface AiAssistantModalProps {
  visible: boolean;
  theme: any;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: AiActionBadge[];
  isError?: boolean;
}

const STARTER_PROMPTS = [
  'How much can I spend today?',
  'Who owes me money right now?',
  'Show my top spending categories this cycle',
  'Log 5,000 for lunch from Cash',
];

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  visible,
  theme,
  onClose,
}) => {
  const {
    settings,
    wallets,
    categories,
    transactions,
    currentCycle,
    dailyAllowanceStats,
    debts,
    spentInCycle,
    incomeInCycle,
    getEffectiveAmount,
    addTransaction,
    addDebt,
    recordDebtPayment,
    getLastCreatedTransactionId,
  } = useBudget();
  const { user, isConfigured } = useAuth();

  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0
  );
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 16 : 16);

  const sessionRef = useRef<JustBudgetAiSession | null>(null);
  if (!sessionRef.current) {
    sessionRef.current = new JustBudgetAiSession();
  }
  const scrollRef = useRef<any>(null);

  const cycleTransactions = useMemo(() => {
    if (!currentCycle) return transactions;
    return transactions.filter(
      (t) => t.date >= currentCycle.start_date && t.date <= currentCycle.end_date
    );
  }, [transactions, currentCycle]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! Ask me about your wallets, daily allowance, open loans, or tell me to log a transaction (including splits and pass-through purchases).',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  const aiContext = useMemo(
    () => ({
      baseCurrency: settings.base_currency || 'TZS',
      wallets,
      categories,
      transactions,
      cycleTransactions,
      currentCycle,
      dailyAllowanceStats,
      debts,
      spentInCycle,
      incomeInCycle,
      getEffectiveAmount,
      addTransaction,
      addDebt,
      recordDebtPayment,
      getLastCreatedTransactionId,
    }),
    [
      settings.base_currency,
      wallets,
      categories,
      transactions,
      cycleTransactions,
      currentCycle,
      dailyAllowanceStats,
      debts,
      spentInCycle,
      incomeInCycle,
      getEffectiveAmount,
      addTransaction,
      addDebt,
      recordDebtPayment,
      getLastCreatedTransactionId,
    ]
  );

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text || sending) return;

    setInputText('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const { reply, actions } = await sessionRef.current!.sendMessage(text, aiContext);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply,
          actions,
        },
      ]);
    } catch (err: any) {
      const rawMsg = err?.message || 'Could not reach Gemini AI.';
      const friendly = rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API has not been used')
        ? 'Firebase AI Logic is not enabled yet on this project. Run `npx -y firebase-tools@latest init ailogic` or enable Gemini Developer API in Firebase Console.'
        : rawMsg;
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: friendly,
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  const handleResetChat = () => {
    sessionRef.current?.reset();
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Started a fresh conversation. Ask me anything about your budget or tell me what to log!',
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[
          styles.container,
          { backgroundColor: theme.background, paddingTop: topInset, paddingBottom: bottomInset },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.divider }]}>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }} accessibilityLabel="Close AI Assistant">
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.onSurface} />
          </TouchableOpacity>
          <View style={[styles.headerBadge, { backgroundColor: theme.primaryContainer }]}>
            <MaterialCommunityIcons name="shimmer" size={18} color={theme.onPrimaryContainer} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15.5, fontWeight: '800', color: theme.onSurface }}>
              Just Budget AI
            </Text>
            <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>
              {AI_MODEL_NAME} • {user ? 'Cloud Sync Active' : isConfigured ? 'Local + Firebase AI' : 'Firebase Not Connected'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleResetChat}
            style={{ padding: 6 }}
            accessibilityLabel="Reset AI conversation"
          >
            <MaterialCommunityIcons name="refresh" size={20} color={theme.onSurfaceVariant} />
          </TouchableOpacity>
        </View>

        {/* Messages */}
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubbleWrap,
                  { alignItems: isUser ? 'flex-end' : 'flex-start' },
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: theme.primary, borderBottomRightRadius: 4 }
                      : msg.isError
                        ? {
                            backgroundColor: theme.errorContainer,
                            borderColor: theme.error,
                            borderWidth: 1,
                            borderBottomLeftRadius: 4,
                          }
                        : {
                            backgroundColor: theme.surface,
                            borderColor: theme.divider,
                            borderWidth: 1,
                            borderBottomLeftRadius: 4,
                          },
                    M3Elevation.level1,
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13.5,
                      lineHeight: 19.5,
                      color: isUser
                        ? theme.onPrimary
                        : msg.isError
                          ? theme.onErrorContainer
                          : theme.onSurface,
                      fontWeight: isUser ? '600' : '500',
                    }}
                  >
                    {msg.text}
                  </Text>
                </View>

                {msg.actions && msg.actions.length > 0 && (
                  <View style={{ gap: 4, marginTop: 4, maxWidth: '88%' }}>
                    {msg.actions.map((act, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.actionChip,
                          { backgroundColor: theme.successContainer },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name="check-circle"
                          size={14}
                          color={theme.onSuccessContainer}
                        />
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '800',
                            color: theme.onSuccessContainer,
                            flexShrink: 1,
                          }}
                        >
                          {act.label}
                          {act.detail ? ` • ${act.detail}` : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })}

          {sending && (
            <View style={[styles.bubbleWrap, { alignItems: 'flex-start' }]}>
              <View
                style={[
                  styles.bubble,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.divider,
                    borderWidth: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  },
                ]}
              >
                <ActivityIndicator size="small" color={theme.primary} />
                <Text style={{ fontSize: 12.5, color: theme.onSurfaceVariant, fontWeight: '600' }}>
                  Thinking...
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Quick Starter Prompts (shown when chat is fresh) */}
        {messages.length <= 2 && !sending && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.suggestionsRow}
          >
            {STARTER_PROMPTS.map((prompt) => (
              <TouchableOpacity
                key={prompt}
                onPress={() => handleSend(prompt)}
                style={[
                  styles.suggestionPill,
                  { backgroundColor: theme.surface, borderColor: theme.divider },
                ]}
                activeOpacity={0.75}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>
                  {prompt}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* Composer */}
        <View style={[styles.composer, { backgroundColor: theme.surface, borderTopColor: theme.divider }]}>
          <TextInput
            style={[
              styles.input,
              { backgroundColor: theme.pillBg, color: theme.onSurface, borderColor: theme.divider },
            ]}
            placeholder="Ask or log (e.g. 'Spent 7k lunch split with Baraka')"
            placeholderTextColor={theme.onSurfaceVariant}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={600}
            returnKeyType="send"
            onSubmitEditing={() => handleSend()}
          />
          <TouchableOpacity
            onPress={() => handleSend()}
            disabled={sending || !inputText.trim()}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  sending || !inputText.trim() ? theme.divider : theme.primary,
              },
            ]}
            accessibilityLabel="Send message"
          >
            <MaterialCommunityIcons
              name="send"
              size={18}
              color={sending || !inputText.trim() ? theme.onSurfaceVariant : theme.onPrimary}
            />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesContent: {
    padding: 14,
    gap: 10,
    paddingBottom: 20,
  },
  bubbleWrap: {
    width: '100%',
  },
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: M3Shape.large,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: M3Shape.full,
  },
  suggestionsRow: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  suggestionPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: M3Shape.full,
    borderWidth: 1,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: M3Shape.large,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
