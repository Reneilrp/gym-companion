jest.mock('react-native', () => ({
  AppState: {
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

import { Exercise, SQLiteExecutor, WorkoutSet } from '../../types/domain';
import {
  calculateRemainingSeconds,
  getRecommendedRestSeconds,
  triggerHaptic,
} from '../useRestTimer';
import {
  completeWorkoutSession,
  createWorkoutSession,
  getRecentSessions,
  saveCompletedSet,
} from '../../services/workoutLogger';

class MockSQLiteExecutor implements SQLiteExecutor {
  public runCalls: Array<{ sql: string; params?: unknown[] }> = [];
  public rows: unknown[] = [];

  async execAsync(_sql: string): Promise<void> {}

  async getFirstAsync<T>(_sql: string, _params?: unknown[]): Promise<T | null> {
    return null;
  }

  async getAllAsync<T>(_sql: string, _params?: unknown[]): Promise<T[]> {
    return this.rows as T[];
  }

  async runAsync(
    sql: string,
    params?: unknown[]
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    this.runCalls.push({ sql, params });
    return { lastInsertRowId: this.runCalls.length, changes: 1 };
  }
}

describe('calculateRemainingSeconds', () => {
  it('returns exact remaining seconds rounded up for partial seconds', () => {
    expect(calculateRemainingSeconds(10_000, 7_000)).toBe(3);
    expect(calculateRemainingSeconds(10_000, 7_001)).toBe(3);
    expect(calculateRemainingSeconds(10_000, 9_500)).toBe(1);
  });

  it('clamps at 0 when nowMs is at or past targetEndMs', () => {
    expect(calculateRemainingSeconds(10_000, 10_000)).toBe(0);
    expect(calculateRemainingSeconds(10_000, 15_000)).toBe(0);
  });

  it('returns 0 when targetEndMs is null', () => {
    expect(calculateRemainingSeconds(null, 10_000)).toBe(0);
  });
});

describe('getRecommendedRestSeconds', () => {
  const compoundExercise: Exercise = {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'arms'],
    category: 'compound',
    defaultRestSec: 120,
  };

  const isolationExercise: Exercise = {
    id: 'cable-fly',
    name: 'Cable Fly',
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    category: 'isolation',
    defaultRestSec: 60,
  };

  it('adds restAdjustmentSec to exercise.defaultRestSec', () => {
    expect(getRecommendedRestSeconds(compoundExercise)).toBe(120);
    expect(getRecommendedRestSeconds(compoundExercise, 30)).toBe(150);
    expect(getRecommendedRestSeconds(isolationExercise, -15)).toBe(45);
  });

  it('clamps minimum recommended rest at 15 seconds', () => {
    expect(getRecommendedRestSeconds(isolationExercise, -100)).toBe(15);
    expect(
      getRecommendedRestSeconds({ ...isolationExercise, defaultRestSec: 10 }, 0)
    ).toBe(15);
  });
});

describe('triggerHaptic', () => {
  it('resolves safely in Node/Jest without throwing', async () => {
    await expect(triggerHaptic('set_complete')).resolves.toBeUndefined();
    await expect(triggerHaptic('rest_done')).resolves.toBeUndefined();
  });
});

describe('workoutLogger', () => {
  it('createWorkoutSession inserts a pending_sync session and returns it', async () => {
    const db = new MockSQLiteExecutor();
    const session = await createWorkoutSession(db, {
      id: 'sess-1',
      mode: 'recommended',
      primaryMuscles: ['chest', 'shoulders'],
      calorieContext: 'surplus',
      startedAt: 1700000000000,
    });

    expect(session).toEqual({
      id: 'sess-1',
      startedAt: 1700000000000,
      mode: 'recommended',
      primaryMuscles: ['chest', 'shoulders'],
      calorieContext: 'surplus',
      syncStatus: 'pending_sync',
    });

    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0].sql).toContain('INSERT INTO workout_sessions');
    expect(db.runCalls[0].params).toEqual([
      'sess-1',
      1700000000000,
      null,
      'recommended',
      JSON.stringify(['chest', 'shoulders']),
      'surplus',
      null,
      'pending_sync',
    ]);
  });

  it('saveCompletedSet persists all set fields into workout_sets', async () => {
    const db = new MockSQLiteExecutor();
    const set: WorkoutSet = {
      id: 'set-1',
      sessionId: 'sess-1',
      exerciseId: 'barbell-bench-press',
      setNumber: 1,
      weight: 80,
      reps: 8,
      rpe: 8.5,
      restTakenSec: 120,
      completedAt: 1700000120000,
    };

    await saveCompletedSet(db, set);

    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0].sql).toContain('INSERT INTO workout_sets');
    expect(db.runCalls[0].params).toEqual([
      'set-1',
      'sess-1',
      'barbell-bench-press',
      1,
      80,
      8,
      8.5,
      120,
      1700000120000,
    ]);
  });

  it('completeWorkoutSession updates ended_at for the session', async () => {
    const db = new MockSQLiteExecutor();
    await completeWorkoutSession(db, 'sess-1', 1700003600000);

    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0].sql).toContain('UPDATE workout_sessions');
    expect(db.runCalls[0].params).toEqual([1700003600000, 'sess-1']);
  });

  it('getRecentSessions maps SQLite rows to WorkoutSession objects', async () => {
    const db = new MockSQLiteExecutor();
    db.rows = [
      {
        id: 'sess-1',
        started_at: 1700000000000,
        ended_at: 1700003600000,
        mode: 'user_custom',
        primary_muscles: '["back","arms"]',
        calorie_context: null,
        notes: 'Solid session',
        sync_status: 'pending_sync',
      },
    ];

    const sessions = await getRecentSessions(db, 10);
    expect(sessions).toEqual([
      {
        id: 'sess-1',
        startedAt: 1700000000000,
        endedAt: 1700003600000,
        mode: 'user_custom',
        primaryMuscles: ['back', 'arms'],
        calorieContext: undefined,
        notes: 'Solid session',
        syncStatus: 'pending_sync',
      },
    ]);
  });
});
