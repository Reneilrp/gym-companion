import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppContext } from '../../src/context/AppContext';
import {
  calculateBarbellPlates,
  suggestNextTarget,
} from '../../src/engine/progressionHelper';
import {
  getRecommendedRestSeconds,
  triggerHaptic,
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
  const insets = useSafeAreaInsets();
  const {
    exercises: allExercises,
    recommendation,
    getSessionPlan,
    getLastSet,
    swapSessionExercise,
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
  const intensityMode = recommendation?.intensityMode ?? 'standard';

  const {
    remainingSec,
    isRunning,
    progress,
    startRest,
    adjustRest,
    skipRest,
  } = useRestTimer();

  const [activeExerciseIndex, setActiveExerciseIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, ExerciseDraft>>({});
  const [lastSetByExercise, setLastSetByExercise] = useState<
    Record<string, { weight: number; reps: number; completedAt: number } | null>
  >({});
  const [completedSetsByExercise, setCompletedSetsByExercise] = useState<
    Record<string, WorkoutSet[]>
  >({});
  const [editingField, setEditingField] = useState<'weight' | 'reps' | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [isSwapModalOpen, setIsSwapModalOpen] = useState(false);
  const [isSwapping, setIsSwapping] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const KeepAwake = await import('expo-keep-awake');
        if (active) {
          await KeepAwake.activateKeepAwakeAsync('live-workout');
        }
      } catch {
        // Unavailable keep-awake runtime should not disrupt a workout.
      }
    })();
    return () => {
      active = false;
      import('expo-keep-awake')
        .then((KeepAwake) => KeepAwake.deactivateKeepAwake('live-workout'))
        .catch(() => {});
    };
  }, []);

  const safeActiveIndex = Math.min(
    activeExerciseIndex,
    Math.max(0, workoutExercises.length - 1)
  );
  const activeExercise = workoutExercises[safeActiveIndex];

  useEffect(() => {
    if (!activeExercise) {
      return;
    }
    const exerciseId = activeExercise.id;
    const isCardio = activeExercise.category === 'cardio';
    if (Object.prototype.hasOwnProperty.call(lastSetByExercise, exerciseId)) {
      return;
    }

    let cancelled = false;
    void getLastSet(exerciseId).then((lastSet) => {
      if (cancelled) {
        return;
      }
      setLastSetByExercise((prev) => ({
        ...prev,
        [exerciseId]: lastSet,
      }));
      const suggestion = suggestNextTarget(lastSet, intensityMode);
      setDrafts((prev) => {
        if (prev[exerciseId]) {
          return prev;
        }
        return {
          ...prev,
          [exerciseId]:
            lastSet === null && isCardio
              ? { weight: 0, reps: 1 }
              : {
                  weight: suggestion.suggestedWeight,
                  reps: suggestion.suggestedReps,
                },
        };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeExercise, getLastSet, intensityMode, lastSetByExercise]);

  const getDraft = (exercise: Exercise): ExerciseDraft => {
    return (
      drafts[exercise.id] ?? {
        weight: exercise.category === 'cardio' ? 0 : 20,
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

  const commitDirectEdit = (exercise: Exercise, field: 'weight' | 'reps') => {
    const parsed = Number(editingValue.trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      const current = getDraft(exercise);
      const nextValue = field === 'reps' ? Math.round(parsed) : parsed;
      setDrafts((prev) => ({
        ...prev,
        [exercise.id]: {
          ...current,
          [field]: nextValue,
        },
      }));
    }
    setEditingField(null);
    setEditingValue('');
  };

  const handleSelectExercise = (index: number) => {
    setEditingField(null);
    setEditingValue('');
    setActiveExerciseIndex(index);
  };

  const handleSwapExercise = async (replacement: Exercise) => {
    if (!sessionId || !activeExercise || isSwapping) {
      return;
    }
    setIsSwapping(true);
    try {
      await swapSessionExercise(sessionId, activeExercise.id, replacement.id);
      setEditingField(null);
      setEditingValue('');
      setIsSwapModalOpen(false);
    } finally {
      setIsSwapping(false);
    }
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

    void triggerHaptic('set_complete');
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

  const swapCandidates = useMemo(() => {
    if (!activeExercise) {
      return [];
    }
    return allExercises.filter(
      (ex) =>
        ex.primaryMuscle === activeExercise.primaryMuscle &&
        ex.id !== activeExercise.id
    );
  }, [allExercises, activeExercise]);

  const activeLastSet = activeExercise
    ? lastSetByExercise[activeExercise.id] ?? null
    : null;
  const activeSuggestion = activeExercise
    ? suggestNextTarget(activeLastSet, intensityMode)
    : null;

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

        {/* Horizontal Active-Exercise Selector Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.exerciseStripContent}
        >
          {workoutExercises.map((exercise, index) => {
            const isSelected = index === safeActiveIndex;
            const setsDone = (completedSetsByExercise[exercise.id] ?? []).length;
            return (
              <Pressable
                key={exercise.id}
                style={({ pressed }) => [
                  styles.exercisePill,
                  isSelected && styles.exercisePillActive,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => handleSelectExercise(index)}
                accessibilityRole="button"
                accessibilityLabel={`Select ${exercise.name}, ${setsDone} sets completed`}
                accessibilityState={{ selected: isSelected }}
              >
                <Text
                  style={[
                    styles.exercisePillName,
                    isSelected && styles.exercisePillNameActive,
                  ]}
                  numberOfLines={1}
                >
                  {exercise.name}
                </Text>
                <View
                  style={[
                    styles.exercisePillCountBadge,
                    isSelected && styles.exercisePillCountBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.exercisePillCountText,
                      isSelected && styles.exercisePillCountTextActive,
                    ]}
                  >
                    {setsDone > 0 ? `✓ ${setsDone}` : '0'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {activeExercise ? (() => {
          const draft = getDraft(activeExercise);
          const loggedSets = completedSetsByExercise[activeExercise.id] ?? [];
          const recommendedRest = getRecommendedRestSeconds(
            activeExercise,
            restAdjustmentSec
          );
          const plateBreakdown =
            activeExercise.category === 'compound'
              ? calculateBarbellPlates(draft.weight)
              : null;

          return (
            <View key={activeExercise.id} style={styles.exerciseCard}>
              <View style={styles.exerciseHeader}>
                <View style={styles.exerciseTitleBlock}>
                  <Text style={styles.exerciseName}>{activeExercise.name}</Text>
                  <Text style={styles.exerciseMeta}>
                    {activeExercise.primaryMuscle.toUpperCase()} •{' '}
                    {activeExercise.category} • {recommendedRest}s rest
                  </Text>
                </View>
                <Pressable
                  style={({ pressed }) => [
                    styles.swapButton,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => setIsSwapModalOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Swap ${activeExercise.name} for another ${activeExercise.primaryMuscle} exercise`}
                >
                  <Text style={styles.swapButtonText}>Swap</Text>
                </Pressable>
              </View>

              {/* Last-Set & Progression Hint Banner */}
              <View style={styles.progressionBanner}>
                <Text style={styles.progressionText}>
                  {activeLastSet
                    ? `Last: ${activeLastSet.weight} kg × ${activeLastSet.reps}  •  ${activeSuggestion?.hint ?? ''}`
                    : activeSuggestion?.hint ?? 'Starter target'}
                </Text>
                <Text style={styles.setProgressText}>
                  {loggedSets.length} done
                </Text>
              </View>

              {/* Weight & Reps Steppers with Tap-to-Type */}
              <View style={styles.stepperGroup}>
                <View style={styles.stepperBox}>
                  <Text style={styles.stepperLabel}>Weight (kg)</Text>
                  <View style={styles.stepperControls}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(activeExercise, 'weight', -2.5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease weight for ${activeExercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>-</Text>
                    </Pressable>
                    {editingField === 'weight' ? (
                      <TextInput
                        style={styles.stepperInput}
                        value={editingValue}
                        onChangeText={setEditingValue}
                        keyboardType="numeric"
                        autoFocus
                        selectTextOnFocus
                        onBlur={() => commitDirectEdit(activeExercise, 'weight')}
                        onSubmitEditing={() =>
                          commitDirectEdit(activeExercise, 'weight')
                        }
                        accessibilityLabel={`Enter weight in kg for ${activeExercise.name}`}
                      />
                    ) : (
                      <Pressable
                        style={styles.stepperValueButton}
                        onPress={() => {
                          setEditingField('weight');
                          setEditingValue(String(draft.weight));
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Weight ${draft.weight} kg, tap to type`}
                      >
                        <Text style={styles.stepperValue}>{draft.weight}</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(activeExercise, 'weight', 2.5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase weight for ${activeExercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>+</Text>
                    </Pressable>
                  </View>
                  {plateBreakdown ? (
                    <Text style={styles.plateHint}>{plateBreakdown.label}</Text>
                  ) : null}
                </View>

                <View style={styles.stepperBox}>
                  <Text style={styles.stepperLabel}>Reps</Text>
                  <View style={styles.stepperControls}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(activeExercise, 'reps', -1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease reps for ${activeExercise.name}`}
                    >
                      <Text style={styles.stepperButtonText}>-</Text>
                    </Pressable>
                    {editingField === 'reps' ? (
                      <TextInput
                        style={styles.stepperInput}
                        value={editingValue}
                        onChangeText={setEditingValue}
                        keyboardType="numeric"
                        autoFocus
                        selectTextOnFocus
                        onBlur={() => commitDirectEdit(activeExercise, 'reps')}
                        onSubmitEditing={() =>
                          commitDirectEdit(activeExercise, 'reps')
                        }
                        accessibilityLabel={`Enter reps for ${activeExercise.name}`}
                      />
                    ) : (
                      <Pressable
                        style={styles.stepperValueButton}
                        onPress={() => {
                          setEditingField('reps');
                          setEditingValue(String(draft.reps));
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Reps ${draft.reps}, tap to type`}
                      >
                        <Text style={styles.stepperValue}>{draft.reps}</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={({ pressed }) => [
                        styles.stepperButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => updateDraft(activeExercise, 'reps', 1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase reps for ${activeExercise.name}`}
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
                onPress={() => handleCompleteSet(activeExercise)}
                accessibilityRole="button"
                accessibilityLabel={`Complete Set for ${activeExercise.name}`}
              >
                <Text style={styles.completeSetButtonText}>
                  Complete Set ({loggedSets.length + 1})
                </Text>
              </Pressable>
            </View>
          );
        })() : null}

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
      <View
        style={[
          styles.restBar,
          { paddingBottom: Math.max(0, insets.bottom) },
        ]}
      >
        <View style={styles.restProgressTrack}>
          <View
            style={[
              styles.restProgressFill,
              { width: `${Math.round(progress * 100)}%` },
            ]}
          />
        </View>
        <View style={styles.restBarInner}>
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

      {/* Swap Exercise Modal */}
      <Modal
        visible={isSwapModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsSwapModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.summaryTitle}>
              Swap {activeExercise?.name ?? 'Exercise'}
            </Text>
            <Text style={styles.exerciseMeta}>
              Showing {activeExercise?.primaryMuscle.toUpperCase() ?? ''} alternatives
            </Text>

            <ScrollView style={styles.swapList}>
              {swapCandidates.length > 0 ? (
                swapCandidates.map((candidate) => (
                  <Pressable
                    key={candidate.id}
                    style={({ pressed }) => [
                      styles.swapOptionRow,
                      pressed && styles.buttonPressed,
                      isSwapping && styles.buttonDisabled,
                    ]}
                    onPress={() => void handleSwapExercise(candidate)}
                    disabled={isSwapping}
                    accessibilityRole="button"
                    accessibilityLabel={`Swap to ${candidate.name}`}
                  >
                    <Text style={styles.swapOptionName}>{candidate.name}</Text>
                    <Text style={styles.exerciseMeta}>
                      {candidate.category} • {candidate.defaultRestSec}s rest
                    </Text>
                  </Pressable>
                ))
              ) : (
                <Text style={styles.exerciseMeta}>
                  No alternative exercises found for this muscle group.
                </Text>
              )}
            </ScrollView>

            <Pressable
              style={({ pressed }) => [
                styles.modalCloseButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => setIsSwapModalOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Cancel Swap Exercise"
            >
              <Text style={styles.restAdjustText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  exerciseStripContent: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  exercisePill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.minHeight,
    maxWidth: 210,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  exercisePillActive: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.accent,
    borderWidth: 1.5,
  },
  exercisePillName: {
    color: colors.textSecondary,
    ...typography.caption,
    fontWeight: '600',
    flexShrink: 1,
  },
  exercisePillNameActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  exercisePillCountBadge: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  exercisePillCountBadgeActive: {
    backgroundColor: colors.accent,
  },
  exercisePillCountText: {
    color: colors.textSecondary,
    ...typography.badge,
  },
  exercisePillCountTextActive: {
    color: colors.accentText,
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
  swapButton: {
    minHeight: touchTarget.minHeight,
    minWidth: touchTarget.minWidth,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swapButtonText: {
    color: colors.accent,
    ...typography.caption,
    fontWeight: '700',
  },
  progressionBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  progressionText: {
    flex: 1,
    color: colors.textSecondary,
    ...typography.caption,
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
  stepperValueButton: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  stepperValue: {
    color: colors.textPrimary,
    ...typography.title,
    minWidth: 40,
    textAlign: 'center',
  },
  stepperInput: {
    minWidth: 56,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radii.sm,
    color: colors.textPrimary,
    ...typography.title,
    textAlign: 'center',
    paddingHorizontal: spacing.xs,
  },
  plateHint: {
    color: colors.textSecondary,
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.xs,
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
  },
  restProgressTrack: {
    height: 4,
    width: '100%',
    backgroundColor: colors.surfaceElevated,
  },
  restProgressFill: {
    height: '100%',
    backgroundColor: '#D4FF33',
  },
  restBarInner: {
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    maxHeight: '75%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  swapList: {
    maxHeight: 300,
  },
  swapOptionRow: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    justifyContent: 'center',
    gap: 2,
  },
  swapOptionName: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  modalCloseButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
