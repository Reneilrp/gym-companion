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

interface CoachUsageRow {
  count: number;
}

interface SessionPlanRow {
  exercise_ids_json: string;
  rest_adjustment_sec: number;
}

interface LastSetRow {
  weight: number;
  reps: number;
  completed_at: number;
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Reads the persisted AI coach message count for a given YYYY-MM-DD date.
 */
export async function getCoachDailyCount(
  db: SQLiteExecutor,
  dateStr: string
): Promise<number> {
  const row = await db.getFirstAsync<CoachUsageRow>(
    `SELECT count
     FROM coach_usage
     WHERE date = ?
     LIMIT 1`,
    [dateStr]
  );
  return row?.count ?? 0;
}

/**
 * Atomically increments and returns the AI coach message count for a given YYYY-MM-DD date.
 */
export async function incrementCoachDailyCount(
  db: SQLiteExecutor,
  dateStr: string
): Promise<number> {
  await db.runAsync(
    `INSERT INTO coach_usage (date, count)
     VALUES (?, 1)
     ON CONFLICT(date) DO UPDATE SET count = count + 1`,
    [dateStr]
  );
  return getCoachDailyCount(db, dateStr);
}

/**
 * Persists an active session's ordered exercise IDs and rest adjustment in SQLite.
 */
export async function saveSessionPlan(
  db: SQLiteExecutor,
  sessionId: string,
  exerciseIds: string[],
  restAdjustmentSec: number,
  nowMs: number = Date.now()
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO session_plans (
      session_id, exercise_ids_json, rest_adjustment_sec, updated_at
    ) VALUES (?, ?, ?, ?)`,
    [sessionId, JSON.stringify(exerciseIds), restAdjustmentSec, nowMs]
  );
}

/**
 * Loads a persisted session plan by session ID, or null if none exists.
 */
export async function getSessionPlanFromDb(
  db: SQLiteExecutor,
  sessionId: string
): Promise<{ exerciseIds: string[]; restAdjustmentSec: number } | null> {
  const row = await db.getFirstAsync<SessionPlanRow>(
    `SELECT exercise_ids_json, rest_adjustment_sec
     FROM session_plans
     WHERE session_id = ?
     LIMIT 1`,
    [sessionId]
  );

  if (!row) {
    return null;
  }

  return {
    exerciseIds: parseStringArray(row.exercise_ids_json),
    restAdjustmentSec: row.rest_adjustment_sec,
  };
}

/**
 * Returns the most recently completed set for a given exercise, or null if none logged.
 */
export async function getLastSetByExercise(
  db: SQLiteExecutor,
  exerciseId: string
): Promise<{ weight: number; reps: number; completedAt: number } | null> {
  const row = await db.getFirstAsync<LastSetRow>(
    `SELECT weight, reps, completed_at
     FROM workout_sets
     WHERE exercise_id = ?
     ORDER BY completed_at DESC
     LIMIT 1`,
    [exerciseId]
  );

  if (!row) {
    return null;
  }

  return {
    weight: row.weight,
    reps: row.reps,
    completedAt: row.completed_at,
  };
}
