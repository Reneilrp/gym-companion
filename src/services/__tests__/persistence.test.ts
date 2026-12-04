import { SQLiteExecutor } from '../../types/domain';
import {
  getCoachDailyCount,
  getLastSetByExercise,
  getSessionPlanFromDb,
  incrementCoachDailyCount,
  saveCompletedSet,
  saveSessionPlan,
} from '../workoutLogger';
import { fetchIsOnline } from '../networkStatus';

interface StoredSet {
  id: string;
  sessionId: string;
  exerciseId: string;
  setNumber: number;
  weight: number;
  reps: number;
  rpe: number | null;
  restTakenSec: number | null;
  completedAt: number;
}

interface StoredPlan {
  sessionId: string;
  exerciseIdsJson: string;
  restAdjustmentSec: number;
  updatedAt: number;
}

class InMemorySQLiteMock implements SQLiteExecutor {
  private coachUsage = new Map<string, number>();
  private sessionPlans = new Map<string, StoredPlan>();
  private workoutSets: StoredSet[] = [];

  async execAsync(_sql: string): Promise<void> {}

  async getFirstAsync<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    if (sql.includes('FROM coach_usage')) {
      const dateStr = String(params[0] ?? '');
      const count = this.coachUsage.get(dateStr);
      return count === undefined ? null : ({ count } as T);
    }

    if (sql.includes('FROM session_plans')) {
      const sessionId = String(params[0] ?? '');
      const plan = this.sessionPlans.get(sessionId);
      if (!plan) {
        return null;
      }
      return {
        exercise_ids_json: plan.exerciseIdsJson,
        rest_adjustment_sec: plan.restAdjustmentSec,
      } as T;
    }

    if (sql.includes('FROM workout_sets')) {
      const exerciseId = String(params[0] ?? '');
      const matches = this.workoutSets
        .filter((s) => s.exerciseId === exerciseId)
        .sort((a, b) => b.completedAt - a.completedAt);
      if (matches.length === 0) {
        return null;
      }
      const latest = matches[0];
      return {
        weight: latest.weight,
        reps: latest.reps,
        completed_at: latest.completedAt,
      } as T;
    }

    return null;
  }

  async runAsync(
    sql: string,
    params: unknown[] = []
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    if (sql.includes('INSERT INTO coach_usage')) {
      const dateStr = String(params[0] ?? '');
      const current = this.coachUsage.get(dateStr) ?? 0;
      this.coachUsage.set(dateStr, current + 1);
      return { lastInsertRowId: 1, changes: 1 };
    }

    if (sql.includes('INSERT OR REPLACE INTO session_plans')) {
      const sessionId = String(params[0] ?? '');
      const exerciseIdsJson = String(params[1] ?? '[]');
      const restAdjustmentSec = Number(params[2] ?? 0);
      const updatedAt = Number(params[3] ?? Date.now());
      this.sessionPlans.set(sessionId, {
        sessionId,
        exerciseIdsJson,
        restAdjustmentSec,
        updatedAt,
      });
      return { lastInsertRowId: 1, changes: 1 };
    }

    if (sql.includes('INSERT INTO workout_sets')) {
      this.workoutSets.push({
        id: String(params[0]),
        sessionId: String(params[1]),
        exerciseId: String(params[2]),
        setNumber: Number(params[3]),
        weight: Number(params[4]),
        reps: Number(params[5]),
        rpe: params[6] !== null ? Number(params[6]) : null,
        restTakenSec: params[7] !== null ? Number(params[7]) : null,
        completedAt: Number(params[8]),
      });
      return { lastInsertRowId: this.workoutSets.length, changes: 1 };
    }

    return { lastInsertRowId: 0, changes: 0 };
  }
}

describe('persistence helpers', () => {
  it('returns 0 when no coach_usage row exists and increments daily count', async () => {
    const db = new InMemorySQLiteMock();
    const today = '2026-12-04';

    expect(await getCoachDailyCount(db, today)).toBe(0);
    expect(await incrementCoachDailyCount(db, today)).toBe(1);
    expect(await incrementCoachDailyCount(db, today)).toBe(2);
    expect(await getCoachDailyCount(db, today)).toBe(2);
    expect(await getCoachDailyCount(db, '2026-12-05')).toBe(0);
  });

  it('saves, loads, and overwrites session plans', async () => {
    const db = new InMemorySQLiteMock();

    expect(await getSessionPlanFromDb(db, 'session_1')).toBeNull();

    await saveSessionPlan(
      db,
      'session_1',
      ['ex_bench', 'ex_row', 'ex_squat'],
      15,
      1000
    );

    expect(await getSessionPlanFromDb(db, 'session_1')).toEqual({
      exerciseIds: ['ex_bench', 'ex_row', 'ex_squat'],
      restAdjustmentSec: 15,
    });

    await saveSessionPlan(
      db,
      'session_1',
      ['ex_incline_db', 'ex_row', 'ex_squat'],
      -10,
      2000
    );

    expect(await getSessionPlanFromDb(db, 'session_1')).toEqual({
      exerciseIds: ['ex_incline_db', 'ex_row', 'ex_squat'],
      restAdjustmentSec: -10,
    });
  });

  it('returns the most recent completed set for an exercise', async () => {
    const db = new InMemorySQLiteMock();

    expect(await getLastSetByExercise(db, 'ex_bench')).toBeNull();

    await saveCompletedSet(db, {
      id: 'set_1',
      sessionId: 'session_1',
      exerciseId: 'ex_bench',
      setNumber: 1,
      weight: 135,
      reps: 10,
      completedAt: 1000,
    });
    await saveCompletedSet(db, {
      id: 'set_2',
      sessionId: 'session_1',
      exerciseId: 'ex_bench',
      setNumber: 2,
      weight: 155,
      reps: 8,
      completedAt: 2500,
    });
    await saveCompletedSet(db, {
      id: 'set_3',
      sessionId: 'session_1',
      exerciseId: 'ex_squat',
      setNumber: 1,
      weight: 225,
      reps: 5,
      completedAt: 3000,
    });

    expect(await getLastSetByExercise(db, 'ex_bench')).toEqual({
      weight: 155,
      reps: 8,
      completedAt: 2500,
    });
  });

  it('falls back to true in Node/Jest when NetInfo native module is unavailable', async () => {
    const online = await fetchIsOnline();
    expect(online).toBe(true);
  });
});
