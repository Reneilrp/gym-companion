import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { useAppContext } from '../../src/context/AppContext';
import { evaluateCustomOverride } from '../../src/engine/recommendationEngine';
import { colors, radii, spacing, touchTarget, typography } from '../../src/theme/tokens';
import { MuscleGroup } from '../../src/types/domain';

const ALL_MUSCLES: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'legs',
  'arms',
  'core',
];

function formatMuscleLabel(muscle: MuscleGroup): string {
  return muscle.charAt(0).toUpperCase() + muscle.slice(1);
}

export default function CustomBuilderScreen() {
  const router = useRouter();
  const {
    exercises,
    recentSessions,
    calories,
    recommendation,
    startWorkoutSession,
  } = useAppContext();

  const [selectedMuscles, setSelectedMuscles] = useState<MuscleGroup[]>([
    'chest',
  ]);
  const [selectedExerciseIds, setSelectedExerciseIds] = useState<Set<string>>(
    new Set()
  );
  const [isStarting, setIsStarting] = useState(false);

  const toggleMuscle = (muscle: MuscleGroup) => {
    setSelectedMuscles((prev) =>
      prev.includes(muscle)
        ? prev.filter((item) => item !== muscle)
        : [...prev, muscle]
    );
  };

  const toggleExercise = (exerciseId: string) => {
    setSelectedExerciseIds((prev) => {
      const next = new Set(prev);
      if (next.has(exerciseId)) {
        next.delete(exerciseId);
      } else {
        next.add(exerciseId);
      }
      return next;
    });
  };

  const selectedExercises = useMemo(
    () => exercises.filter((ex) => selectedExerciseIds.has(ex.id)),
    [exercises, selectedExerciseIds]
  );

  // Evaluate recovery warnings for toggled muscles + any muscle represented by selected exercises.
  const evaluatedMuscles = useMemo(() => {
    const combined = new Set<MuscleGroup>(selectedMuscles);
    for (const ex of selectedExercises) {
      combined.add(ex.primaryMuscle);
    }
    return Array.from(combined);
  }, [selectedMuscles, selectedExercises]);

  const { warnings } = useMemo(
    () => evaluateCustomOverride(evaluatedMuscles, recentSessions),
    [evaluatedMuscles, recentSessions]
  );

  const filteredExercises = useMemo(() => {
    if (selectedMuscles.length === 0) {
      return exercises;
    }
    return exercises.filter((ex) =>
      selectedMuscles.includes(ex.primaryMuscle)
    );
  }, [exercises, selectedMuscles]);

  const handleStartCustomWorkout = async () => {
    if (selectedExercises.length === 0 || isStarting) {
      return;
    }
    setIsStarting(true);
    try {
      const calorieContext = calories
        ? `mode:user_custom|active:${calories.activeCalories}|resting:${calories.restingCalories}`
        : 'mode:user_custom';

      const session = await startWorkoutSession(
        'user_custom',
        selectedExercises,
        calorieContext,
        recommendation?.restAdjustmentSec ?? 0
      );
      router.push(`/workout/${session.id}` as Href);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <View style={styles.headerBlock}>
          <Text style={styles.sectionLabel}>USER IN COMMAND</Text>
          <Text style={styles.title}>Build Your Own Session</Text>
          <Text style={styles.subtitle}>
            Toggle target muscle groups and pick any exercises. Recovery
            advisories never block your choice.
          </Text>
        </View>

        {/* Muscle Group Toggles */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>1. Target Muscle Groups</Text>
          <View style={styles.chipGrid}>
            {ALL_MUSCLES.map((muscle) => {
              const active = selectedMuscles.includes(muscle);
              return (
                <Pressable
                  key={muscle}
                  style={({ pressed }) => [
                    styles.muscleChip,
                    active && styles.muscleChipActive,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => toggleMuscle(muscle)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Toggle ${formatMuscleLabel(muscle)}`}
                >
                  <Text
                    style={[
                      styles.muscleChipText,
                      active && styles.muscleChipTextActive,
                    ]}
                  >
                    {active ? `✓ ${formatMuscleLabel(muscle)}` : formatMuscleLabel(muscle)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Non-blocking Recovery Warning Banners (Icon + Text) */}
        {warnings.length > 0 ? (
          <View style={styles.warningContainer} accessibilityRole="alert">
            {warnings.map((warning) => (
              <View key={warning} style={styles.warningBanner}>
                <Text style={styles.warningIcon} accessibilityLabel="Warning">
                  [!]
                </Text>
                <Text style={styles.warningText}>{warning}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Exercise Library Selection */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>2. Select Exercises</Text>
            <Text style={styles.selectionCount}>
              {selectedExercises.length} selected
            </Text>
          </View>

          <View style={styles.exerciseList}>
            {filteredExercises.map((exercise) => {
              const isSelected = selectedExerciseIds.has(exercise.id);
              return (
                <Pressable
                  key={exercise.id}
                  style={({ pressed }) => [
                    styles.exerciseRow,
                    isSelected && styles.exerciseRowSelected,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => toggleExercise(exercise.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${isSelected ? 'Deselect' : 'Select'} ${exercise.name}`}
                >
                  <View
                    style={[
                      styles.checkbox,
                      isSelected && styles.checkboxSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.checkboxMark,
                        isSelected && styles.checkboxMarkSelected,
                      ]}
                    >
                      {isSelected ? '✓' : '+'}
                    </Text>
                  </View>
                  <View style={styles.exerciseInfo}>
                    <Text style={styles.exerciseName}>{exercise.name}</Text>
                    <Text style={styles.exerciseMeta}>
                      {formatMuscleLabel(exercise.primaryMuscle)} •{' '}
                      {exercise.category} • {exercise.defaultRestSec}s rest
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Sticky Footer CTA */}
      <View style={styles.stickyFooter}>
        <Pressable
          style={({ pressed }) => [
            styles.startButton,
            selectedExercises.length === 0 && styles.startButtonDisabled,
            pressed && selectedExercises.length > 0 && styles.buttonPressed,
          ]}
          onPress={handleStartCustomWorkout}
          disabled={selectedExercises.length === 0 || isStarting}
          accessibilityRole="button"
          accessibilityLabel="Start Custom Workout"
        >
          <Text
            style={[
              styles.startButtonText,
              selectedExercises.length === 0 && styles.startButtonTextDisabled,
            ]}
          >
            {isStarting
              ? 'Starting...'
              : selectedExercises.length === 0
                ? 'Select at least 1 exercise'
                : `Start Custom Workout (${selectedExercises.length})`}
          </Text>
        </Pressable>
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
    paddingBottom: 110,
  },
  headerBlock: {
    gap: spacing.xs,
  },
  sectionLabel: {
    color: colors.accent,
    ...typography.badge,
  },
  title: {
    color: colors.textPrimary,
    ...typography.display,
  },
  subtitle: {
    color: colors.textSecondary,
    ...typography.body,
    lineHeight: 21,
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
    alignItems: 'center',
  },
  cardTitle: {
    color: colors.textPrimary,
    ...typography.title,
  },
  selectionCount: {
    color: colors.accent,
    ...typography.caption,
    fontWeight: '700',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  muscleChip: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  muscleChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  muscleChipText: {
    color: colors.textPrimary,
    ...typography.subtitle,
  },
  muscleChipTextActive: {
    color: colors.accentText,
    fontWeight: '700',
  },
  warningContainer: {
    gap: spacing.sm,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warningSurface,
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  warningIcon: {
    color: colors.warning,
    ...typography.subtitle,
    fontWeight: '800',
  },
  warningText: {
    flex: 1,
    color: colors.textPrimary,
    ...typography.body,
    lineHeight: 20,
  },
  exerciseList: {
    gap: spacing.sm,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget.minHeight + 8,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  exerciseRowSelected: {
    borderColor: colors.accent,
    backgroundColor: '#222B1E',
  },
  checkbox: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkboxMark: {
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  checkboxMarkSelected: {
    color: colors.accentText,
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
  stickyFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bgBase,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    padding: spacing.lg,
  },
  startButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  startButtonDisabled: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
  },
  startButtonText: {
    color: colors.accentText,
    ...typography.subtitle,
    fontWeight: '700',
  },
  startButtonTextDisabled: {
    color: colors.textSecondary,
  },
  buttonPressed: {
    opacity: 0.8,
  },
});
