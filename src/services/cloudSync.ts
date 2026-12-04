import { MuscleGroup, SQLiteExecutor, WorkoutSession } from '../types/domain';

interface PendingSessionRow {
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
 * Syncs local `pending_sync` workout sessions to the cloud when Online Pro is active and online.
 */
export async function syncPendingSessions(deps: {
  db: SQLiteExecutor;
  isOnline: boolean;
  hasPro: boolean;
  uploadSessions: (sessions: WorkoutSession[]) => Promise<void>;
}): Promise<{
  syncedCount: number;
  skippedReason?: 'offline' | 'not_pro' | 'nothing_to_sync';
}> {
  if (!deps.hasPro) {
    return { syncedCount: 0, skippedReason: 'not_pro' };
  }

  if (!deps.isOnline) {
    return { syncedCount: 0, skippedReason: 'offline' };
  }

  if (!deps.db.getAllAsync) {
    return { syncedCount: 0, skippedReason: 'nothing_to_sync' };
  }

  const rows = await deps.db.getAllAsync<PendingSessionRow>(
    `SELECT id, started_at, ended_at, mode, primary_muscles, calorie_context, notes, sync_status
     FROM workout_sessions
     WHERE sync_status = 'pending_sync'
     ORDER BY started_at ASC`
  );

  if (rows.length === 0) {
    return { syncedCount: 0, skippedReason: 'nothing_to_sync' };
  }

  const sessions: WorkoutSession[] = rows.map((row) => ({
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at ?? undefined,
    mode: row.mode,
    primaryMuscles: parsePrimaryMuscles(row.primary_muscles),
    calorieContext: row.calorie_context ?? undefined,
    notes: row.notes ?? undefined,
    syncStatus: row.sync_status,
  }));

  await deps.uploadSessions(sessions);

  for (const session of sessions) {
    await deps.db.runAsync(
      `UPDATE workout_sessions
       SET sync_status = 'synced'
       WHERE id = ?`,
      [session.id]
    );
  }

  return { syncedCount: sessions.length };
}
