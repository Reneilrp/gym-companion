import {
  MuscleGroup,
  SQLiteExecutor,
  WorkoutSession,
  WorkoutSet,
} from '../types/domain';

export interface CreateWorkoutSessionInput {
  id: string;
  mode: 'recommended' | 'user_custom';
  primaryMuscles: MuscleGroup[];
  calorieContext?: string;
  startedAt?: number;
}

interface WorkoutSessionRow {
  id: string;
  started_at: number;
  ended_at: number | null;
  mode: 'recommended' | 'user_custom';
  primary_muscles: string;
  calorie_context: string | null;
  notes: string | null;
  sync_status: 'local_only' | 'pending_sync' | 'synced';
}

function parsePrimaryMuscles(raw: string): MuscleGroup[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MuscleGroup[]) : [];
  } catch {
    return [];
  }
}

/**
 * Creates a new local workout session queued for sync (`pending_sync`).
 */
export async function createWorkoutSession(
  db: SQLiteExecutor,
  input: CreateWorkoutSessionInput
): Promise<WorkoutSession> {
  const startedAt = input.startedAt ?? Date.now();
  const session: WorkoutSession = {
    id: input.id,
    startedAt,
    mode: input.mode,
    primaryMuscles: input.primaryMuscles,
    ...(input.calorieContext !== undefined
      ? { calorieContext: input.calorieContext }
      : {}),
    syncStatus: 'pending_sync',
  };

  await db.runAsync(
    `INSERT INTO workout_sessions (
      id, started_at, ended_at, mode, primary_muscles, calorie_context, notes, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      session.id,
      session.startedAt,
      null,
      session.mode,
      JSON.stringify(session.primaryMuscles),
      session.calorieContext ?? null,
      null,
      session.syncStatus,
    ]
  );

  return session;
}

/**
 * Persists a completed set to local SQLite immediately.
 */
export async function saveCompletedSet(
  db: SQLiteExecutor,
  set: WorkoutSet
): Promise<void> {
  await db.runAsync(
    `INSERT INTO workout_sets (
      id, session_id, exercise_id, set_number, weight, reps, rpe, rest_taken_sec, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      set.id,
      set.sessionId,
      set.exerciseId,
      set.setNumber,
      set.weight,
      set.reps,
      set.rpe ?? null,
      set.restTakenSec ?? null,
      set.completedAt,
    ]
  );
}

/**
 * Marks a workout session as completed with an end timestamp.
 */
export async function completeWorkoutSession(
  db: SQLiteExecutor,
  sessionId: string,
  endedAt: number = Date.now()
): Promise<void> {
  await db.runAsync(
    `UPDATE workout_sessions
     SET ended_at = ?, sync_status = 'pending_sync'
     WHERE id = ?`,
    [endedAt, sessionId]
  );
}

/**
 * Fetches recent workout sessions ordered from newest to oldest.
 */
export async function getRecentSessions(
  db: SQLiteExecutor,
  limit = 20
): Promise<WorkoutSession[]> {
  if (!db.getAllAsync) {
    return [];
  }

  const rows = await db.getAllAsync<WorkoutSessionRow>(
    `SELECT id, started_at, ended_at, mode, primary_muscles, calorie_context, notes, sync_status
     FROM workout_sessions
     ORDER BY started_at DESC
     LIMIT ?`,
    [limit]
  );

  return rows.map((row) => ({
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at ?? undefined,
    mode: row.mode,
    primaryMuscles: parsePrimaryMuscles(row.primary_muscles),
    calorieContext: row.calorie_context ?? undefined,
    notes: row.notes ?? undefined,
    syncStatus: row.sync_status,
  }));
}
