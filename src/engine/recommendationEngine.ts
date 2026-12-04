import {
  CalorieSnapshot,
  Exercise,
  ExerciseCategory,
  MuscleGroup,
  SplitType,
  UserProfile,
  WorkoutSession,
} from '../types/domain';

export type RecommendedSplitTag =
  | 'push'
  | 'pull'
  | 'legs'
  | 'upper'
  | 'lower'
  | 'full_body'
  | 'active_recovery';

export type IntensityMode =
  | 'standard'
  | 'moderate_deficit'
  | 'surplus_overload';

export interface WorkoutRecommendation {
  recommendedSplitTag: RecommendedSplitTag;
  targetMuscles: MuscleGroup[];
  exercises: Exercise[];
  intensityMode: IntensityMode;
  restAdjustmentSec: number;
  reason: string;
}

export interface RecommendNextWorkoutInput {
  profile: UserProfile;
  calories: CalorieSnapshot | null;
  recentSessions: WorkoutSession[];
  exercises: Exercise[];
  nowMs?: number;
}

const HOUR_MS = 3_600_000;
const RECOVERY_WINDOW_HOURS = 36;
const RECOVERY_WINDOW_MS = RECOVERY_WINDOW_HOURS * HOUR_MS;

interface SplitOption {
  tag: Exclude<RecommendedSplitTag, 'active_recovery'>;
  label: string;
  keyMuscles: MuscleGroup[];
  targetMuscles: MuscleGroup[];
}

const PPL_ROTATION: SplitOption[] = [
  {
    tag: 'push',
    label: 'Push',
    keyMuscles: ['chest', 'shoulders'],
    targetMuscles: ['chest', 'shoulders', 'arms'],
  },
  {
    tag: 'pull',
    label: 'Pull',
    keyMuscles: ['back'],
    targetMuscles: ['back', 'arms'],
  },
  {
    tag: 'legs',
    label: 'Legs',
    keyMuscles: ['legs'],
    targetMuscles: ['legs', 'core'],
  },
];

const SPLIT_ROTATIONS: Record<SplitType, SplitOption[]> = {
  PPL: PPL_ROTATION,
  'Upper/Lower': [
    {
      tag: 'upper',
      label: 'Upper',
      keyMuscles: ['chest', 'back', 'shoulders'],
      targetMuscles: ['chest', 'back', 'shoulders', 'arms'],
    },
    {
      tag: 'lower',
      label: 'Lower',
      keyMuscles: ['legs'],
      targetMuscles: ['legs', 'core'],
    },
  ],
  'Full Body': [
    {
      tag: 'full_body',
      label: 'Full Body',
      keyMuscles: ['chest', 'back', 'legs'],
      targetMuscles: ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'],
    },
  ],
  Custom: PPL_ROTATION,
};

const CATEGORY_PRIORITY: Record<ExerciseCategory, number> = {
  compound: 0,
  isolation: 1,
  cardio: 2,
};

function formatMuscleName(muscle: MuscleGroup): string {
  return muscle.charAt(0).toUpperCase() + muscle.slice(1);
}

function getMuscleLastTrainedAt(
  recentSessions: WorkoutSession[],
  nowMs: number
): Map<MuscleGroup, number> {
  const lastTrained = new Map<MuscleGroup, number>();

  for (const session of recentSessions) {
    const sessionTs = session.endedAt ?? session.startedAt;
    if (sessionTs > nowMs) {
      continue;
    }
    for (const muscle of session.primaryMuscles) {
      const prev = lastTrained.get(muscle);
      if (prev === undefined || sessionTs > prev) {
        lastTrained.set(muscle, sessionTs);
      }
    }
  }

  return lastTrained;
}

function isMuscleRecovering(
  lastTrainedAt: number | undefined,
  nowMs: number
): boolean {
  return lastTrainedAt !== undefined && nowMs - lastTrainedAt < RECOVERY_WINDOW_MS;
}

function getOptionLastTrainedAt(
  option: SplitOption,
  lastTrained: Map<MuscleGroup, number>
): number {
  let latest = -Infinity;
  for (const muscle of option.keyMuscles) {
    const ts = lastTrained.get(muscle);
    if (ts !== undefined && ts > latest) {
      latest = ts;
    }
  }
  return latest;
}

function resolveCalorieAdjustment(calories: CalorieSnapshot | null): {
  intensityMode: IntensityMode;
  restAdjustmentSec: number;
  targetExerciseCount: number;
} {
  if (calories?.intakeCalories !== undefined) {
    const netDelta =
      calories.intakeCalories -
      (calories.restingCalories + calories.activeCalories);

    if (netDelta < -500) {
      return {
        intensityMode: 'moderate_deficit',
        restAdjustmentSec: 30,
        targetExerciseCount: 4,
      };
    }

    if (netDelta > 250) {
      return {
        intensityMode: 'surplus_overload',
        restAdjustmentSec: 0,
        targetExerciseCount: 6,
      };
    }
  }

  return {
    intensityMode: 'standard',
    restAdjustmentSec: 0,
    targetExerciseCount: 5,
  };
}

function selectExercisesForMuscles(
  exercises: Exercise[],
  targetMuscles: MuscleGroup[],
  recoveringMuscles: Set<MuscleGroup>,
  targetCount: number
): Exercise[] {
  const byMuscle = new Map<MuscleGroup, Exercise[]>();

  for (const muscle of targetMuscles) {
    if (recoveringMuscles.has(muscle)) {
      continue;
    }
    const matching = exercises
      .filter((ex) => ex.primaryMuscle === muscle)
      .sort(
        (a, b) => CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category]
      );
    if (matching.length > 0) {
      byMuscle.set(muscle, matching);
    }
  }

  // Fallback if all target muscles are recovering (e.g. active recovery)
  if (byMuscle.size === 0) {
    for (const muscle of targetMuscles) {
      const matching = exercises
        .filter((ex) => ex.primaryMuscle === muscle)
        .sort(
          (a, b) =>
            CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category]
        );
      if (matching.length > 0) {
        byMuscle.set(muscle, matching);
      }
    }
  }

  const selected: Exercise[] = [];
  const cursors = new Map<MuscleGroup, number>();

  while (selected.length < targetCount) {
    let addedInPass = false;
    for (const muscle of targetMuscles) {
      if (selected.length >= targetCount) {
        break;
      }
      const pool = byMuscle.get(muscle);
      if (!pool) {
        continue;
      }
      const idx = cursors.get(muscle) ?? 0;
      if (idx < pool.length) {
        selected.push(pool[idx]);
        cursors.set(muscle, idx + 1);
        addedInPass = true;
      }
    }
    if (!addedInPass) {
      break;
    }
  }

  return selected;
}

function buildReason(
  chosenLabel: string,
  recoveringMuscles: Set<MuscleGroup>,
  intensityMode: IntensityMode,
  isEmptyHistory: boolean
): string {
  const parts: string[] = [];

  if (recoveringMuscles.size > 0) {
    const muscleList = Array.from(recoveringMuscles)
      .map(formatMuscleName)
      .join(', ');
    parts.push(
      `Recommending ${chosenLabel} while ${muscleList} recover (within ${RECOVERY_WINDOW_HOURS}h window).`
    );
  } else if (isEmptyHistory) {
    parts.push(`Fresh start — recommending ${chosenLabel} workout.`);
  } else {
    parts.push(`All muscle groups recovered — recommending ${chosenLabel}.`);
  }

  if (intensityMode === 'moderate_deficit') {
    parts.push(
      'Steep calorie deficit detected: trimmed volume and added +30s rest.'
    );
  } else if (intensityMode === 'surplus_overload') {
    parts.push('Calorie surplus detected: prioritizing progressive overload.');
  }

  return parts.join(' ');
}

/**
 * Generates an offline deterministic workout recommendation based on split rotation,
 * 36-hour per-muscle recovery windows, and daily calorie balance.
 */
export function recommendNextWorkout(
  input: RecommendNextWorkoutInput
): WorkoutRecommendation {
  const nowMs = input.nowMs ?? Date.now();
  const lastTrained = getMuscleLastTrainedAt(input.recentSessions, nowMs);
  const recoveringMuscles = new Set<MuscleGroup>();

  for (const [muscle, ts] of lastTrained.entries()) {
    if (isMuscleRecovering(ts, nowMs)) {
      recoveringMuscles.add(muscle);
    }
  }

  const rotation = SPLIT_ROTATIONS[input.profile.preferredSplit] ?? PPL_ROTATION;
  const availableOptions = rotation.filter(
    (opt) => !opt.keyMuscles.some((m) => recoveringMuscles.has(m))
  );

  const { intensityMode, restAdjustmentSec, targetExerciseCount } =
    resolveCalorieAdjustment(input.calories);

  if (availableOptions.length === 0) {
    const recoveryExercises = input.exercises
      .filter((ex) => ex.category === 'cardio' || ex.primaryMuscle === 'core')
      .slice(0, Math.min(3, targetExerciseCount));

    return {
      recommendedSplitTag: 'active_recovery',
      targetMuscles: ['core'],
      exercises: recoveryExercises,
      intensityMode,
      restAdjustmentSec,
      reason: buildReason(
        'Active Recovery',
        recoveringMuscles,
        intensityMode,
        input.recentSessions.length === 0
      ),
    };
  }

  // Pick the available split option whose key muscles were trained least recently.
  // Ties preserve rotation order (e.g. Push first for PPL).
  let chosen = availableOptions[0];
  let oldestTs = getOptionLastTrainedAt(chosen, lastTrained);

  for (let i = 1; i < availableOptions.length; i++) {
    const candidate = availableOptions[i];
    const candidateTs = getOptionLastTrainedAt(candidate, lastTrained);
    if (candidateTs < oldestTs) {
      chosen = candidate;
      oldestTs = candidateTs;
    }
  }

  const exercises = selectExercisesForMuscles(
    input.exercises,
    chosen.targetMuscles,
    recoveringMuscles,
    targetExerciseCount
  );

  return {
    recommendedSplitTag: chosen.tag,
    targetMuscles: chosen.targetMuscles,
    exercises,
    intensityMode,
    restAdjustmentSec,
    reason: buildReason(
      chosen.label,
      recoveringMuscles,
      intensityMode,
      input.recentSessions.length === 0
    ),
  };
}

/**
 * Evaluates a user's custom muscle selection against recent sessions and returns
 * recovery warnings for any muscle trained within the last 36 hours.
 */
export function evaluateCustomOverride(
  selectedMuscles: MuscleGroup[],
  recentSessions: WorkoutSession[],
  nowMs: number = Date.now()
): { warnings: string[] } {
  const lastTrained = getMuscleLastTrainedAt(recentSessions, nowMs);
  const warnings: string[] = [];
  const seen = new Set<MuscleGroup>();

  for (const muscle of selectedMuscles) {
    if (seen.has(muscle)) {
      continue;
    }
    seen.add(muscle);

    const ts = lastTrained.get(muscle);
    if (isMuscleRecovering(ts, nowMs) && ts !== undefined) {
      const hoursAgo = Math.max(1, Math.round((nowMs - ts) / HOUR_MS));
      warnings.push(
        `You trained ${formatMuscleName(muscle)} ${hoursAgo}h ago — consider lighter volume or switching to another muscle group.`
      );
    }
  }

  return { warnings };
}
