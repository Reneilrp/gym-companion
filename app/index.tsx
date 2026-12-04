import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
  IntensityMode,
  RecommendedSplitTag,
} from '../src/engine/recommendationEngine';
import { colors, radii, spacing, touchTarget, typography } from '../src/theme/tokens';

const SPLIT_LABELS: Record<RecommendedSplitTag, string> = {
  push: 'PUSH',
  pull: 'PULL',
  legs: 'LEGS',
  upper: 'UPPER',
  lower: 'LOWER',
  full_body: 'FULL BODY',
  active_recovery: 'ACTIVE RECOVERY',
};

const INTENSITY_LABELS: Record<IntensityMode, string> = {
  standard: 'Standard Load',
  moderate_deficit: 'Deficit Trim (+30s Rest)',
  surplus_overload: 'Surplus Overload',
};

const SOURCE_LABELS = {
  health_connect: 'Health Connect',
  healthkit: 'Apple HealthKit',
  manual: 'Manual Entry',
} as const;

export default function HomeDashboardScreen() {
  const router = useRouter();
  const {
    isReady,
    error,
    profile,
    calories,
    recommendation,
    recentSessions,
    startWorkoutSession,
    saveManualCalories,
  } = useAppContext();

  const [isCalorieModalOpen, setIsCalorieModalOpen] = useState(false);
  const [activeInput, setActiveInput] = useState('0');
  const [restingInput, setRestingInput] = useState('0');
  const [intakeInput, setIntakeInput] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [isSavingCalories, setIsSavingCalories] = useState(false);

  useEffect(() => {
    if (calories) {
      setActiveInput(String(calories.activeCalories));
      setRestingInput(String(calories.restingCalories));
      setIntakeInput(
        calories.intakeCalories !== undefined
          ? String(calories.intakeCalories)
          : ''
      );
    }
  }, [calories]);

  const handleOpenCalorieEditor = () => {
    if (calories) {
      setActiveInput(String(calories.activeCalories));
      setRestingInput(String(calories.restingCalories));
      setIntakeInput(
        calories.intakeCalories !== undefined
          ? String(calories.intakeCalories)
          : ''
      );
    }
    setIsCalorieModalOpen(true);
  };

  const handleSaveCalories = async () => {
    setIsSavingCalories(true);
    try {
      const active = Number(activeInput) || 0;
      const resting = Number(restingInput) || 0;
      const parsedIntake = intakeInput.trim() === '' ? undefined : Number(intakeInput);
      await saveManualCalories(active, resting, parsedIntake);
      setIsCalorieModalOpen(false);
    } finally {
      setIsSavingCalories(false);
    }
  };

  const handleQuickCaloriePreset = async (
    preset: 'deficit' | 'maintenance' | 'surplus'
  ) => {
    if (isSavingCalories) {
      return;
    }
    setIsSavingCalories(true);
    try {
      const currentBurn =
        (calories?.activeCalories ?? 0) + (calories?.restingCalories ?? 0);
      const active =
        currentBurn > 0 ? (calories?.activeCalories ?? 0) : 400;
      const resting =
        currentBurn > 0
          ? (calories?.restingCalories ?? 0)
          : Math.max(1200, profile.dailyCalorieTarget - 400);
      const baseBurn = active + resting;

      const intakeByPreset = {
        deficit: Math.max(0, baseBurn - 650),
        maintenance: baseBurn,
        surplus: baseBurn + 350,
      } as const;

      await saveManualCalories(active, resting, intakeByPreset[preset]);
    } finally {
      setIsSavingCalories(false);
    }
  };

  const handleStartRecommended = async () => {
    if (!recommendation || isStarting) {
      return;
    }
    setIsStarting(true);
    try {
      const calorieContext = calories
        ? `mode:${recommendation.intensityMode}|active:${calories.activeCalories}|resting:${calories.restingCalories}`
        : `mode:${recommendation.intensityMode}`;
      const session = await startWorkoutSession(
        'recommended',
        recommendation.exercises,
        calorieContext,
        recommendation.restAdjustmentSec
      );
      router.push(`/workout/${session.id}` as Href);
    } finally {
      setIsStarting(false);
    }
  };

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>Loading training engine...</Text>
      </View>
    );
  }

  const totalBurned =
    (calories?.activeCalories ?? 0) + (calories?.restingCalories ?? 0);
  const intakeCalories = calories?.intakeCalories;
  const intakeBurnRatio =
    intakeCalories !== undefined && totalBurned > 0
      ? Math.min(1, Math.max(0, intakeCalories / totalBurned))
      : 0;
  const activePreset =
    intakeCalories === undefined
      ? null
      : recommendation?.intensityMode === 'moderate_deficit'
        ? 'deficit'
        : recommendation?.intensityMode === 'surplus_overload'
          ? 'surplus'
          : 'maintenance';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {error ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorText}>[!] {error}</Text>
        </View>
      ) : null}

      {/* Quick Navigation Row */}
      <View style={styles.quickNavRow}>
        <Pressable
          style={({ pressed }) => [
            styles.quickNavButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={() => router.push('/coach' as Href)}
          accessibilityRole="button"
          accessibilityLabel="Open AI Coach"
        >
          <Text style={styles.quickNavText}>AI Coach</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.quickNavButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={() => router.push('/settings' as Href)}
          accessibilityRole="button"
          accessibilityLabel="Open Settings"
        >
          <Text style={styles.quickNavText}>Settings</Text>
        </Pressable>
      </View>

      {/* Calorie Snapshot Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.sectionLabel}>TODAY'S ENERGY</Text>
            <Text style={styles.cardTitle}>Calorie Snapshot</Text>
          </View>
          <View style={styles.sourceBadge}>
            <Text style={styles.sourceBadgeText}>
              {calories ? SOURCE_LABELS[calories.source] : 'Manual'}
            </Text>
          </View>
        </View>

        <View style={styles.calorieGrid}>
          <View style={styles.calorieStat}>
            <Text style={styles.statValue}>{calories?.activeCalories ?? 0}</Text>
            <Text style={styles.statLabel}>Active kcal</Text>
          </View>
          <View style={styles.calorieStat}>
            <Text style={styles.statValue}>{calories?.restingCalories ?? 0}</Text>
            <Text style={styles.statLabel}>Resting kcal</Text>
          </View>
          <View style={styles.calorieStat}>
            <Text style={styles.statValue}>
              {calories?.intakeCalories !== undefined
                ? calories.intakeCalories
                : '—'}
            </Text>
            <Text style={styles.statLabel}>Intake kcal</Text>
          </View>
        </View>

        <Text style={styles.calorieSubtext}>
          Total Daily Burn: {totalBurned} kcal
        </Text>

        {/* Intake vs. Burn Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>Intake vs. Burn</Text>
            <Text style={styles.progressValue}>
              {intakeCalories !== undefined ? intakeCalories : '—'} / {totalBurned} kcal
            </Text>
          </View>
          <View
            style={styles.progressTrack}
            accessible
            accessibilityLabel={`Intake vs Burn: ${intakeCalories ?? 0} of ${totalBurned} kilocalories`}
          >
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(intakeBurnRatio * 100)}%` },
              ]}
            />
          </View>
        </View>

        {/* 1-Tap Calorie Quick-Chips */}
        <View style={styles.quickChipsRow}>
          {(
            [
              { key: 'deficit', label: 'Deficit' },
              { key: 'maintenance', label: 'Maintenance' },
              { key: 'surplus', label: 'Surplus' },
            ] as const
          ).map((chip) => {
            const isActive = activePreset === chip.key;
            return (
              <Pressable
                key={chip.key}
                style={({ pressed }) => [
                  styles.quickChip,
                  isActive && styles.quickChipActive,
                  pressed && styles.buttonPressed,
                  isSavingCalories && styles.buttonDisabled,
                ]}
                onPress={() => void handleQuickCaloriePreset(chip.key)}
                disabled={isSavingCalories}
                accessibilityRole="button"
                accessibilityLabel={`Set ${chip.label} calorie target`}
                accessibilityState={{ selected: isActive }}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    isActive && styles.quickChipTextActive,
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={handleOpenCalorieEditor}
          accessibilityRole="button"
          accessibilityLabel="Log or Edit Calories"
        >
          <Text style={styles.secondaryButtonText}>Log / Edit Calories</Text>
        </Pressable>
      </View>

      {/* Today's Recommended Workout Card */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>SMART ENGINE</Text>
        <Text style={styles.cardTitle}>Today's Recommended Workout</Text>

        {recommendation ? (
          <>
            <View style={styles.badgeRow}>
              <View style={styles.splitBadge}>
                <Text style={styles.splitBadgeText}>
                  {SPLIT_LABELS[recommendation.recommendedSplitTag]}
                </Text>
              </View>
              <View style={styles.intensityBadge}>
                <Text style={styles.intensityBadgeText}>
                  {INTENSITY_LABELS[recommendation.intensityMode]}
                </Text>
              </View>
            </View>

            <Text style={styles.reasonText}>{recommendation.reason}</Text>

            <View style={styles.exerciseList}>
              {recommendation.exercises.map((exercise, index) => (
                <View key={exercise.id} style={styles.exerciseRow}>
                  <View style={styles.exerciseIndexBadge}>
                    <Text style={styles.exerciseIndexText}>{index + 1}</Text>
                  </View>
                  <View style={styles.exerciseInfo}>
                    <Text style={styles.exerciseName}>{exercise.name}</Text>
                    <Text style={styles.exerciseMeta}>
                      {exercise.primaryMuscle.toUpperCase()} • {exercise.category} • Rest{' '}
                      {Math.max(
                        15,
                        exercise.defaultRestSec + recommendation.restAdjustmentSec
                      )}
                      s
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
                isStarting && styles.buttonDisabled,
              ]}
              onPress={handleStartRecommended}
              disabled={isStarting}
              accessibilityRole="button"
              accessibilityLabel="Start Recommended Workout"
            >
              <Text style={styles.primaryButtonText}>
                {isStarting ? 'Starting...' : 'Start Recommended'}
              </Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.reasonText}>
            No exercises loaded yet. Check your local database setup.
          </Text>
        )}
      </View>

      {/* User-in-Command Override CTA */}
      <Pressable
        style={({ pressed }) => [
          styles.commandButton,
          pressed && styles.buttonPressed,
        ]}
        onPress={() => router.push('/builder')}
        accessibilityRole="button"
        accessibilityLabel="Build or Command My Own Workout"
      >
        <Text style={styles.commandButtonText}>Build / Command My Own</Text>
        <Text style={styles.commandButtonSubtext}>
          Override split, pick muscles & exercises freely
        </Text>
      </Pressable>

      {/* Recent Activity Footer */}
      <View style={styles.footerInfo}>
        <Text style={styles.footerText}>
          Completed & logged sessions: {recentSessions.length}
        </Text>
      </View>

      {/* Manual Calorie Editor Modal */}
      <Modal
        visible={isCalorieModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsCalorieModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>Log / Edit Calories</Text>
            <Text style={styles.modalHint}>
              Manual values override or fill in when Health sensors are unavailable.
            </Text>

            <Text style={styles.inputLabel}>Active Calories (kcal)</Text>
            <TextInput
              style={styles.input}
              value={activeInput}
              onChangeText={setActiveInput}
              keyboardType="numeric"
              placeholder="e.g. 450"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Active Calories"
            />

            <Text style={styles.inputLabel}>Resting Calories (kcal)</Text>
            <TextInput
              style={styles.input}
              value={restingInput}
              onChangeText={setRestingInput}
              keyboardType="numeric"
              placeholder="e.g. 1700"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Resting Calories"
            />

            <Text style={styles.inputLabel}>Calorie Intake (optional)</Text>
            <TextInput
              style={styles.input}
              value={intakeInput}
              onChangeText={setIntakeInput}
              keyboardType="numeric"
              placeholder="e.g. 2200"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Calorie Intake"
            />

            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.modalCancelButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => setIsCalorieModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel Calorie Edit"
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.modalSaveButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleSaveCalories}
                disabled={isSavingCalories}
                accessibilityRole="button"
                accessibilityLabel="Save Calories"
              >
                <Text style={styles.primaryButtonText}>
                  {isSavingCalories ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  loadingText: {
    color: colors.textSecondary,
    ...typography.body,
  },
  errorBanner: {
    backgroundColor: colors.warningSurface,
    borderColor: colors.warningBorder,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorText: {
    color: colors.warning,
    ...typography.caption,
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  quickNavButton: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  quickNavText: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  sectionLabel: {
    color: colors.accent,
    ...typography.badge,
  },
  cardTitle: {
    color: colors.textPrimary,
    ...typography.title,
    marginTop: spacing.xs,
  },
  sourceBadge: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  sourceBadgeText: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  calorieGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  calorieStat: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: 'center',
  },
  statValue: {
    color: colors.textPrimary,
    ...typography.title,
  },
  statLabel: {
    color: colors.textSecondary,
    ...typography.caption,
    marginTop: spacing.xs,
  },
  calorieSubtext: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  progressSection: {
    gap: spacing.xs,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    color: colors.textSecondary,
    ...typography.caption,
    fontWeight: '600',
  },
  progressValue: {
    color: colors.textPrimary,
    ...typography.caption,
    fontWeight: '600',
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
  },
  quickChipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickChip: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  quickChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  quickChipText: {
    color: colors.textPrimary,
    ...typography.caption,
    fontWeight: '600',
  },
  quickChipTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  splitBadge: {
    backgroundColor: colors.accent,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  splitBadgeText: {
    color: colors.accentText,
    ...typography.badge,
  },
  intensityBadge: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  intensityBadgeText: {
    color: colors.textPrimary,
    ...typography.caption,
  },
  reasonText: {
    color: colors.textSecondary,
    ...typography.body,
    lineHeight: 21,
  },
  exerciseList: {
    gap: spacing.sm,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  exerciseIndexBadge: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseIndexText: {
    color: colors.accent,
    ...typography.caption,
    fontWeight: '700',
  },
  exerciseInfo: {
    flex: 1,
    gap: 2,
  },
  exerciseName: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  exerciseMeta: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  primaryButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  primaryButtonText: {
    color: colors.accentText,
    ...typography.subtitle,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  commandButton: {
    minHeight: touchTarget.minHeight + 16,
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1.5,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  commandButtonText: {
    color: colors.accent,
    ...typography.title,
  },
  commandButtonSubtext: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  footerInfo: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  footerText: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalHint: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  inputLabel: {
    color: colors.textPrimary,
    ...typography.caption,
    fontWeight: '600',
  },
  input: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    color: colors.textPrimary,
    paddingHorizontal: spacing.md,
    ...typography.body,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  modalCancelButton: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveButton: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
