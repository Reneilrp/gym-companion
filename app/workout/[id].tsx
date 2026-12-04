import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppContext } from '../../src/context/AppContext';
import {
  getRecommendedRestSeconds,
  useRestTimer,
} from '../../src/hooks/useRestTimer';
import { colors, radii, spacing, touchTarget, typography } from '../../src/theme/tokens';
import { Exercise, WorkoutSet } from '../../src/types/domain';

interface ExerciseDraft {
  weight: number;
  reps: number;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function LiveWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    exercises: allExercises,
    recommendation,
    getSessionPlan,
    logCompletedSet,
    finishWorkoutSession,
  } = useAppContext();

  const sessionId = Array.isArray(id) ? id[0] : id ?? '';
  const plan = getSessionPlan(sessionId);

  const workoutExercises: Exercise[] = useMemo(() => {
    if (plan && plan.exercises.length > 0) {
      return plan.exercises;
    }
    if (recommendation && recommendation.exercises.length > 0) {
      return recommendation.exercises;
    }
    return allExercises.slice(0, 4);
  }, [plan, recommendation, allExercises]);

  const restAdjustmentSec =
    plan?.restAdjustmentSec ?? recommendation?.restAdjustmentSec ?? 0;

  const { remainingSec, isRunning, startRest, adjustRest, skipRest } =
    useRestTimer();

  const [drafts, setDrafts] = useState<Record<string, ExerciseDraft>>({});
  const [completedSetsByExercise, setCompletedSetsByExercise] = useState<
    Record<string, WorkoutSet[]>
  >({});
  const [isFinishing, setIsFinishing] = useState(false);

  const getDraft = (exercise: Exercise): ExerciseDraft => {
    return (
      drafts[exercise.id] ?? {
        weight: exercise.category === 'cardio' ? 0 : 135,
        reps: exercise.category === 'cardio' ? 1 : 8,
      }
    );
  };

  const updateDraft = (
    exercise: Exercise,
    field: 'weight' | 'reps',
    delta: number
  ) => {
    const current = getDraft(exercise);
    const nextValue = Math.max(0, current[field] + delta);
    setDrafts((prev) => ({
      ...prev,
      [exercise.id]: {
        ...current,
        [field]: nextValue,
      },
    }));
  };

  const handleCompleteSet = async (exercise: Exercise) => {
    if (!sessionId) {
      return;
    }
    const draft = getDraft(exercise);
    const existingSets = completedSetsByExercise[exercise.id] ?? [];
    const setNumber = existingSets.length + 1;
    const recommendedRest = getRecommendedRestSeconds(
      exercise,
      restAdjustmentSec
    );

    const savedSet = await logCompletedSet({
      sessionId,
      exerciseId: exercise.id,
      setNumber,
      weight: draft.weight,
      reps: draft.reps,
      restTakenSec: recommendedRest,
    });

    setCompletedSetsByExercise((prev) => ({
      ...prev,
      [exercise.id]: [...(prev[exercise.id] ?? []), savedSet],
    }));

    startRest(recommendedRest);
  };

  const handleFinishWorkout = async () => {
    if (isFinishing) {
      return;
    }
    setIsFinishing(true);
    try {
      skipRest();
      if (sessionId) {
        await finishWorkoutSession(sessionId);
      }
      router.replace('/');
    } finally {
      setIsFinishing(false);
    }
  };

  const totalCompletedSets = Object.values(completedSetsByExercise).reduce(
    (sum, sets) => sum + sets.length,
    0
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <View style={styles.summaryBar}>
          <View>
            <Text style={styles.sectionLabel}>LIVE SESSION</Text>
            <Text style={styles.summaryTitle}>
              {plan?.session.mode === 'user_custom'
                ? 'Custom Workout'
                : 'Recommended Workout'}
            </Text>
          </View>
          <View style={styles.setsCountBadge}>
            <Text style={styles.setsCountText}>
              {totalCompletedSets} {totalCompletedSets === 1 ? 'Set' : 'Sets'}
            </Text>
          </View>
        </View>

        {workoutExercises.map((exercise) => {
          const draft = getDraft(exercise);
          const loggedSets = completedSetsByExercise[exercise.id] ?? [];
          const recommendedRest = getRecommendedRestSeconds(
            exercise,
            restAdjustmentSec
          );

          return (
            <View key={exercise.id} style={styles.exerciseCard}>
              <View style={styles.exerciseHeader}>
                <View style={styles.exerciseTitleBlock}>
                  <Text style={styles.exerciseName}>{exercise.name}</Text>
                  <Text style={styles.exerciseMeta}>
                    {exercise.primaryMuscle.toUpperCase()} • {exercise.category} •{' '}
                    {recommendedRest}s rest
                  </Text>
                </View>
                <Text style={styles.setProgressText}>
                  {loggedSets.length} done
                </Text>
              </View>

              {/* Weight & Reps Steppers */}
              <View style={styles.stepperGroup}>
                <View style={styles.stepperBox}>
                  <Text style={styles.stepperLabel}>Weight (lbs)</Text>
                  <View style={styles.stepperControls}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(exercise, 'weight', -5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease weight for ${exercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>-</Text>
                    </Pressable>
                    <Text style={styles.stepperValue}>{draft.weight}</Text>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(exercise, 'weight', 5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase weight for ${exercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>+</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.stepperBox}>
                  <Text style={styles.stepperLabel}>Reps</Text>
                  <View style={styles.stepperControls}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(exercise, 'reps', -1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease reps for ${exercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>-</Text>
                    </Pressable>
                    <Text style={styles.stepperValue}>{draft.reps}</Text>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(exercise, 'reps', 1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase reps for ${exercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* Logged Sets Pills */}
              {loggedSets.length > 0 ? (
                <View style={styles.loggedSetsRow}>
                  {loggedSets.map((set) => (
                    <View key={set.id} style={styles.loggedSetPill}>
                      <Text style={styles.loggedSetText}>
                        #{set.setNumber}: {set.weight} × {set.reps}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.completeSetButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => handleCompleteSet(exercise)}
                accessibilityRole="button"
                accessibilityLabel={`Complete Set for ${exercise.name}`}
              >
                <Text style={styles.completeSetButtonText}>
                  Complete Set ({loggedSets.length + 1})
                </Text>
              </Pressable>
            </View>
          );
        })}

        <Pressable
          style={({ pressed }) => [
            styles.finishButton,
            pressed && styles.buttonPressed,
            isFinishing && styles.buttonDisabled,
          ]}
          onPress={handleFinishWorkout}
          disabled={isFinishing}
          accessibilityRole="button"
          accessibilityLabel="Finish Workout"
        >
          <Text style={styles.finishButtonText}>
            {isFinishing ? 'Finishing...' : 'Finish Workout'}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Thumb-Zone Sticky Bottom Rest Bar */}
      <View style={styles.restBar}>
        <View style={styles.restTimerInfo}>
          <Text style={styles.restStatusLabel}>
            {isRunning ? 'REST TIMER' : 'REST READY'}
          </Text>
          <Text style={styles.restCountdown}>
            {isRunning
              ? `${formatCountdown(remainingSec)} (${remainingSec}s)`
              : '0:00'}
          </Text>
        </View>

        <View style={styles.restActions}>
          <Pressable
            style={({ pressed }) => [
              styles.restAdjustButton,
              !isRunning && styles.buttonDisabled,
              pressed && isRunning && styles.buttonPressed,
            ]}
            onPress={() => adjustRest(-15)}
            disabled={!isRunning}
            accessibilityRole="button"
            accessibilityLabel="Subtract 15 seconds from rest timer"
          >
            <Text style={styles.restAdjustText}>-15s</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.restAdjustButton,
              !isRunning && styles.buttonDisabled,
              pressed && isRunning && styles.buttonPressed,
            ]}
            onPress={() => adjustRest(15)}
            disabled={!isRunning}
            accessibilityRole="button"
            accessibilityLabel="Add 15 seconds to rest timer"
          >
            <Text style={styles.restAdjustText}>+15s</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.skipRestButton,
              !isRunning && styles.buttonDisabled,
              pressed && isRunning && styles.buttonPressed,
            ]}
            onPress={skipRest}
            disabled={!isRunning}
            accessibilityRole="button"
            accessibilityLabel="Skip Rest"
          >
            <Text style={styles.skipRestText}>Skip Rest</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: 140,
  },
  summaryBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    color: colors.accent,
    ...typography.badge,
  },
  summaryTitle: {
    color: colors.textPrimary,
    ...typography.title,
    marginTop: spacing.xs,
  },
  setsCountBadge: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  setsCountText: {
    color: colors.accent,
    ...typography.subtitle,
  },
  exerciseCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  exerciseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  exerciseTitleBlock: {
    flex: 1,
    gap: 2,
  },
  exerciseName: {
    color: colors.textPrimary,
    ...typography.title,
  },
  exerciseMeta: {
    color: colors.textSecondary,
    ...typography.caption,
  },
  setProgressText: {
    color: colors.accent,
    ...typography.caption,
    fontWeight: '700',
  },
  stepperGroup: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  stepperBox: {
    flex: 1,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  stepperLabel: {
    color: colors.textSecondary,
    ...typography.caption,
    textAlign: 'center',
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepperButton: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonText: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
  },
  stepperValue: {
    color: colors.textPrimary,
    ...typography.title,
    minWidth: 40,
    textAlign: 'center',
  },
  loggedSetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  loggedSetPill: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  loggedSetText: {
    color: colors.success,
    ...typography.caption,
    fontWeight: '600',
  },
  completeSetButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  completeSetButtonText: {
    color: colors.accentText,
    ...typography.subtitle,
    fontWeight: '700',
  },
  finishButton: {
    minHeight: touchTarget.minHeight + 4,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.accent,
    borderWidth: 1.5,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  finishButtonText: {
    color: colors.accent,
    ...typography.subtitle,
    fontWeight: '700',
  },
  restBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  restTimerInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  restStatusLabel: {
    color: colors.textSecondary,
    ...typography.badge,
  },
  restCountdown: {
    color: colors.accent,
    ...typography.title,
  },
  restActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  restAdjustButton: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restAdjustText: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  skipRestButton: {
    flex: 1.4,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.warningSurface,
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipRestText: {
    color: colors.warning,
    ...typography.subtitle,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
});
