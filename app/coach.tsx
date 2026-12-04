import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { useAppContext } from '../src/context/AppContext';
import {
  AI_COACH_DAILY_CAP,
  buildCoachContextSummary,
  sendCoachMessage,
} from '../src/services/aiCoach';
import {
  colors,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../src/theme/tokens';

interface ChatMessage {
  id: string;
  role: 'user' | 'coach';
  text: string;
}

const QUICK_PROMPTS = [
  'Why this workout?',
  'Adjust for leg soreness',
] as const;

export default function AiCoachScreen() {
  const router = useRouter();
  const {
    entitlement,
    coachDailyCount,
    incrementCoachDailyCount,
    recommendation,
    calories,
    recentSessions,
  } = useAppContext();

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isOnline] = useState(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true
  );
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'coach',
      text: 'Ask about today’s split, recovery adjustments, or calorie-aware pacing.',
    },
  ]);

  const contextSummary = useMemo(
    () =>
      buildCoachContextSummary({
        recommendation: recommendation
          ? {
              recommendedSplitTag: recommendation.recommendedSplitTag,
              reason: recommendation.reason,
            }
          : undefined,
        calories,
        recentSessions,
      }),
    [recommendation, calories, recentSessions]
  );

  const remainingMessages = Math.max(0, AI_COACH_DAILY_CAP - coachDailyCount);

  const callCoachEndpoint = async (payload: {
    message: string;
    contextSummary: string;
  }): Promise<string> => {
    const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    if (!baseUrl || !anonKey) {
      return `Coach guidance (${payload.contextSummary}): Keep 1–2 reps in reserve on primary lifts and match rest to your recovery target.`;
    }

    const response = await fetch(`${baseUrl}/functions/v1/ai-coach`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error('Unable to reach AI Coach service.');
    }

    const data = (await response.json()) as { reply?: string };
    return (
      data.reply ??
      'Stay consistent with controlled reps and progressive overload.'
    );
  };

  const handleSend = async (rawMessage: string) => {
    const trimmed = rawMessage.trim();
    if (!trimmed || isSending) {
      return;
    }

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsSending(true);

    try {
      const result = await sendCoachMessage({
        message: trimmed,
        isOnline,
        hasPro: entitlement.onlineProUnlocked,
        dailyCount: coachDailyCount,
        contextSummary,
        callApi: callCoachEndpoint,
      });

      if (result.incremented) {
        incrementCoachDailyCount();
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `coach_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'coach',
          text: result.reply,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `coach_err_${Date.now()}`,
          role: 'coach',
          text:
            err instanceof Error
              ? err.message
              : 'Coach request failed. Please try again.',
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        {/* Status Banner */}
        <View
          style={[
            styles.statusBanner,
            entitlement.onlineProUnlocked && isOnline
              ? styles.statusBannerActive
              : styles.statusBannerNotice,
          ]}
        >
          <View style={styles.statusHeaderRow}>
            <Text style={styles.statusTitle}>
              {entitlement.onlineProUnlocked
                ? isOnline
                  ? 'Online Pro Active'
                  : 'Offline Mode'
                : 'Online Pro Required'}
            </Text>
            <View style={styles.quotaPill}>
              <Text style={styles.quotaText}>
                {remainingMessages} / {AI_COACH_DAILY_CAP} left today
              </Text>
            </View>
          </View>
          <Text style={styles.statusSubtitle}>
            {entitlement.onlineProUnlocked
              ? isOnline
                ? 'Cost-capped AI Coach ready for today’s training context.'
                : 'Reconnect to ask the AI Coach. Offline logging remains active.'
              : 'Base offline training is active forever. Unlock Online Pro in Settings for AI coaching.'}
          </Text>
          {!entitlement.onlineProUnlocked ? (
            <Pressable
              style={({ pressed }) => [
                styles.upgradeLinkButton,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push('/settings' as Href)}
              accessibilityRole="button"
              accessibilityLabel="Go to Settings to unlock Online Pro"
            >
              <Text style={styles.upgradeLinkText}>
                Open Settings to Upgrade
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Quick Prompt Chips */}
        <View style={styles.chipsSection}>
          <Text style={styles.sectionLabel}>QUICK PROMPTS</Text>
          <View style={styles.chipsRow}>
            {QUICK_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                style={({ pressed }) => [
                  styles.chipButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => void handleSend(prompt)}
                accessibilityRole="button"
                accessibilityLabel={`Ask coach: ${prompt}`}
              >
                <Text style={styles.chipText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Chat Thread */}
        <View style={styles.thread}>
          {messages.map((msg) => (
            <View
              key={msg.id}
              style={[
                styles.bubble,
                msg.role === 'user' ? styles.userBubble : styles.coachBubble,
              ]}
            >
              <Text
                style={[
                  styles.bubbleRole,
                  msg.role === 'user'
                    ? styles.userBubbleRole
                    : styles.coachBubbleRole,
                ]}
              >
                {msg.role === 'user' ? 'YOU' : 'AI COACH'}
              </Text>
              <Text
                style={[
                  styles.bubbleText,
                  msg.role === 'user'
                    ? styles.userBubbleText
                    : styles.coachBubbleText,
                ]}
              >
                {msg.text}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Composer */}
      <View style={styles.composerRow}>
        <TextInput
          style={styles.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder="Ask about your workout or recovery..."
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="AI Coach message input"
          returnKeyType="send"
          onSubmitEditing={() => void handleSend(inputText)}
        />
        <Pressable
          style={({ pressed }) => [
            styles.sendButton,
            pressed && styles.pressed,
            isSending && styles.disabledButton,
          ]}
          onPress={() => void handleSend(inputText)}
          disabled={isSending}
          accessibilityRole="button"
          accessibilityLabel="Send message to AI Coach"
        >
          {isSending ? (
            <ActivityIndicator size="small" color={colors.accentText} />
          ) : (
            <Text style={styles.sendButtonText}>Send</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  statusBanner: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    gap: spacing.sm,
  },
  statusBannerActive: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  statusBannerNotice: {
    backgroundColor: colors.warningSurface,
    borderColor: colors.warningBorder,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  statusTitle: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  quotaPill: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quotaText: {
    ...typography.caption,
    color: colors.accent,
  },
  statusSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  upgradeLinkButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  upgradeLinkText: {
    ...typography.subtitle,
    color: colors.accentText,
  },
  chipsSection: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.badge,
    color: colors.textSecondary,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chipButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  chipText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  thread: {
    gap: spacing.md,
  },
  bubble: {
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  userBubble: {
    backgroundColor: colors.accent,
    alignSelf: 'flex-end',
    maxWidth: '88%',
  },
  coachBubble: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: '92%',
  },
  bubbleRole: {
    ...typography.badge,
  },
  userBubbleRole: {
    color: colors.accentText,
  },
  coachBubbleRole: {
    color: colors.accent,
  },
  bubbleText: {
    ...typography.body,
  },
  userBubbleText: {
    color: colors.accentText,
  },
  coachBubbleText: {
    color: colors.textPrimary,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.bgBase,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  sendButton: {
    minHeight: touchTarget.minHeight,
    minWidth: 76,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  sendButtonText: {
    ...typography.subtitle,
    color: colors.accentText,
  },
  pressed: {
    opacity: 0.85,
  },
  disabledButton: {
    opacity: 0.6,
  },
});
