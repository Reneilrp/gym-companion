jest.mock('react-native', () => ({
  AppState: {
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

import { SEED_EXERCISES } from '../db/seedExercises';
import {
  evaluateCustomOverride,
  recommendNextWorkout,
} from '../engine/recommendationEngine';
import {
  calculateBarbellPlates,
  suggestNextTarget,
} from '../engine/progressionHelper';
import {
  calculateRemainingSeconds,
  getRecommendedRestSeconds,
} from '../hooks/useRestTimer';
import { buildCoachContextSummary, sendCoachMessage } from '../services/aiCoach';
import { syncPendingSessions } from '../services/cloudSync';
import { getCachedEntitlement, purchaseOnlinePro } from '../services/entitlements';
import { syncTodayCalories } from '../services/healthSync';
import {
  completeWorkoutSession,
  createWorkoutSession,
  getLastSetByExercise,
  saveCompletedSet,
} from '../services/workoutLogger';
import { SQLiteExecutor, UserProfile, WorkoutSession } from '../types/domain';

function createInMemoryJourneyDb(): {
  db: SQLiteExecutor;
  sessions: WorkoutSession[];
  sets: Array<{ id: string; sessionId: string; exerciseId: string; weight: number; reps: number; completedAt: number }>;
  entitlementRow: { online_pro_unlocked: number; purchase_token: string | null; verified_at: number | null } | null;
} {
  const sessions: WorkoutSession[] = [];
  const sets: Array<{ id: string; sessionId: string; exerciseId: string; weight: number; reps: number; completedAt: number }> = [];
  let entitlementRow: { online_pro_unlocked: number; purchase_token: string | null; verified_at: number | null } | null = null;

  const db: SQLiteExecutor = {
    execAsync: async () => {},
    getFirstAsync: async <T>(sql: string, params: unknown[] = []): Promise<T | null> => {
      if (sql.includes('FROM workout_sets')) {
        const exerciseId = String(params[0]);
        const match = [...sets]
          .filter((s) => s.exerciseId === exerciseId)
          .sort((a, b) => b.completedAt - a.completedAt)[0];
        return (match ? { weight: match.weight, reps: match.reps, completed_at: match.completedAt } : null) as T | null;
      }
      if (sql.includes('FROM entitlements')) {
        return entitlementRow as T | null;
      }
      return null;
    },
    getAllAsync: async <T>(sql: string): Promise<T[]> => {
      if (sql.includes("sync_status = 'pending_sync'")) {
        return sessions
          .filter((s) => s.syncStatus === 'pending_sync')
          .map((s) => ({
            id: s.id,
            started_at: s.startedAt,
            ended_at: s.endedAt ?? null,
            mode: s.mode,
            primary_muscles: JSON.stringify(s.primaryMuscles),
            calorie_context: s.calorieContext ?? null,
            notes: s.notes ?? null,
            sync_status: s.syncStatus,
          })) as T[];
      }
      return [] as T[];
    },
    runAsync: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('INSERT INTO workout_sessions')) {
        sessions.push({
          id: String(params[0]),
          startedAt: Number(params[1]),
          endedAt: params[2] !== null ? Number(params[2]) : undefined,
          mode: params[3] as 'recommended' | 'user_custom',
          primaryMuscles: JSON.parse(String(params[4])),
          calorieContext: params[5] !== null ? String(params[5]) : undefined,
          notes: params[6] !== null ? String(params[6]) : undefined,
          syncStatus: params[7] as 'local_only' | 'pending_sync' | 'synced',
        });
      } else if (sql.includes('UPDATE workout_sessions') && sql.includes('ended_at')) {
        const endedAt = Number(params[0]);
        const id = String(params[1]);
        const found = sessions.find((s) => s.id === id);
        if (found) found.endedAt = endedAt;
      } else if (sql.includes('UPDATE workout_sessions') && sql.includes("sync_status = 'synced'")) {
        const id = String(params[0]);
        const found = sessions.find((s) => s.id === id);
        if (found) found.syncStatus = 'synced';
      } else if (sql.includes('INSERT INTO workout_sets')) {
        sets.push({
          id: String(params[0]),
          sessionId: String(params[1]),
          exerciseId: String(params[2]),
          weight: Number(params[4]),
          reps: Number(params[5]),
          completedAt: Number(params[8]),
        });
      } else if (sql.includes('INSERT OR REPLACE INTO entitlements')) {
        entitlementRow = {
          online_pro_unlocked: Number(params[0]),
          purchase_token: params[1] !== null ? String(params[1]) : null,
          verified_at: params[2] !== null ? Number(params[2]) : null,
        };
      }
      return { lastInsertRowId: 1, changes: 1 };
    },
  };

  return {
    db,
    sessions,
    sets,
    get entitlementRow() {
      return entitlementRow;
    },
  };
}

describe('Feature Journeys (End-to-End Offline-First -> Online Pro)', () => {
  const profile: UserProfile = {
    id: 'local',
    goal: 'bulk',
    experience: 'intermediate',
    preferredSplit: 'PPL',
    dailyCalorieTarget: 2400,
  };

  test('Journey 1: Offline calorie fallback -> starter Push -> set logging -> rest timer -> progression & plates', async () => {
    const harness = createInMemoryJourneyDb();
    const now = 1_733_300_000_000;

    // 1. Health Connect fails offline -> falls back to manual surplus snapshot
    const calories = await syncTodayCalories({
      platform: 'android',
      nowMs: now,
      readHealthConnect: async () => {
        throw new Error('HEALTH_CONNECT_UNAVAILABLE');
      },
      getManualFallback: async () => ({
        date: '2026-12-04',
        activeCalories: 400,
        restingCalories: 1700,
        intakeCalories: 2600,
        source: 'manual',
        syncedAt: now,
      }),
    });
    expect(calories.source).toBe('manual');

    // 2. Recommendation engine detects surplus and recommends starter Push
    const rec = recommendNextWorkout({
      profile,
      calories,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: now,
    });
    expect(rec.recommendedSplitTag).toBe('push');
    expect(rec.intensityMode).toBe('surplus_overload');

    // 3. Start workout, log a set at 100 kg, verify plate breakdown & drift-free rest timer
    const firstExercise = rec.exercises[0];
    const session = await createWorkoutSession(harness.db, {
      id: 'sess-1',
      mode: 'recommended',
      primaryMuscles: rec.targetMuscles,
      startedAt: now,
    });
    await saveCompletedSet(harness.db, {
      id: 'set-1',
      sessionId: session.id,
      exerciseId: firstExercise.id,
      setNumber: 1,
      weight: 100,
      reps: 8,
      completedAt: now + 60_000,
    });
    await completeWorkoutSession(harness.db, session.id, now + 180_000);

    const restSec = getRecommendedRestSeconds(firstExercise, rec.restAdjustmentSec);
    expect(calculateRemainingSeconds(now + restSec * 1000, now + 30_000)).toBe(restSec - 30);
    expect(calculateBarbellPlates(100).perSide).toEqual([20, 20]);

    // 4. Next session pre-fills from SQLite and suggests +2.5 kg progression on surplus
    const lastSet = await getLastSetByExercise(harness.db, firstExercise.id);
    expect(lastSet).toEqual({ weight: 100, reps: 8, completedAt: now + 60_000 });
    const nextTarget = suggestNextTarget(lastSet, rec.intensityMode);
    expect(nextTarget.suggestedWeight).toBe(102.5);
  });

  test('Journey 2: Leg Day yesterday -> Push/Pull today + non-blocking User-in-Command override', () => {
    const now = 1_733_300_000_000;
    const yesterdayLegs: WorkoutSession = {
      id: 'legs-1',
      startedAt: now - 20 * 3600_000,
      endedAt: now - 19 * 3600_000,
      mode: 'recommended',
      primaryMuscles: ['legs'],
      syncStatus: 'pending_sync',
    };

    const rec = recommendNextWorkout({
      profile,
      calories: null,
      recentSessions: [yesterdayLegs],
      exercises: SEED_EXERCISES,
      nowMs: now,
    });
    expect(rec.recommendedSplitTag).not.toBe('legs');
    expect(rec.reason).toContain('Legs');

    const override = evaluateCustomOverride(['legs'], [yesterdayLegs], now);
    expect(override.warnings).toHaveLength(1);
    expect(override.warnings[0]).toMatch(/legs/i);
  });

  test('Journey 3: Offline-to-Online one-time Pro upgrade -> cloud sync -> capped AI Coach', async () => {
    const harness = createInMemoryJourneyDb();
    const now = 1_733_300_000_000;

    // 1. Offline workout queued as pending_sync
    await createWorkoutSession(harness.db, {
      id: 'sess-offline',
      mode: 'user_custom',
      primaryMuscles: ['back'],
      startedAt: now,
    });

    // 2. Non-Pro sync is blocked
    const blockedSync = await syncPendingSessions({
      db: harness.db,
      isOnline: true,
      hasPro: false,
      uploadSessions: async () => {},
    });
    expect(blockedSync.skippedReason).toBe('not_pro');

    // 3. Purchase one-time Online Pro -> cached in SQLite
    const entitlement = await purchaseOnlinePro({
      db: harness.db,
      purchasePackage: async () => ({ unlocked: true, purchaseToken: 'play_tok_123' }),
      nowMs: now,
    });
    expect(entitlement.onlineProUnlocked).toBe(true);
    expect((await getCachedEntitlement(harness.db)).onlineProUnlocked).toBe(true);

    // 4. Online Pro syncs pending workouts -> marked synced
    const uploadedIds: string[] = [];
    const syncRes = await syncPendingSessions({
      db: harness.db,
      isOnline: true,
      hasPro: entitlement.onlineProUnlocked,
      uploadSessions: async (rows) => {
        uploadedIds.push(...rows.map((r) => r.id));
      },
    });
    expect(syncRes.syncedCount).toBe(1);
    expect(uploadedIds).toEqual(['sess-offline']);
    expect(harness.sessions[0].syncStatus).toBe('synced');

    // 5. AI Coach enforces offline gate, daily cap, and succeeds under cap
    const contextSummary = buildCoachContextSummary({
      calories: null,
      recentSessions: harness.sessions,
    });
    const offlineReply = await sendCoachMessage({
      message: 'What should I train?',
      isOnline: false,
      hasPro: true,
      dailyCount: 0,
      contextSummary,
      callApi: async () => 'Should not run',
    });
    expect(offlineReply.reason).toBe('offline');

    const okReply = await sendCoachMessage({
      message: 'What should I train?',
      isOnline: true,
      hasPro: true,
      dailyCount: 3,
      contextSummary,
      callApi: async () => 'Try Push today with 150s rest on compounds.',
    });
    expect(okReply.reason).toBe('ok');
    expect(okReply.incremented).toBe(true);
  });
});
