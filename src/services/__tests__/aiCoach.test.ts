import { CalorieSnapshot, SQLiteExecutor, WorkoutSession } from '../../types/domain';
import {
  AI_COACH_DAILY_CAP,
  buildCoachContextSummary,
  sendCoachMessage,
} from '../aiCoach';
import { syncPendingSessions } from '../cloudSync';
import {
  createRevenueCatPurchaser,
  getCachedEntitlement,
  ONLINE_PRO_ENTITLEMENT_ID,
  purchaseOnlinePro,
} from '../entitlements';

describe('aiCoach service', () => {
  it('blocks non-Pro users with an Online Pro upgrade message without calling callApi', async () => {
    const callApi = jest.fn();

    const result = await sendCoachMessage({
      message: 'Why this workout?',
      isOnline: true,
      hasPro: false,
      dailyCount: 0,
      contextSummary: 'Split: push',
      callApi,
    });

    expect(callApi).not.toHaveBeenCalled();
    expect(result.incremented).toBe(false);
    expect(result.reason).toBe('not_pro');
    expect(result.reply).toMatch(/Online Pro/i);
  });

  it('returns an offline notice for offline Pro users without calling callApi', async () => {
    const callApi = jest.fn();

    const result = await sendCoachMessage({
      message: 'Why this workout?',
      isOnline: false,
      hasPro: true,
      dailyCount: 2,
      contextSummary: 'Split: push',
      callApi,
    });

    expect(callApi).not.toHaveBeenCalled();
    expect(result.incremented).toBe(false);
    expect(result.reason).toBe('offline');
    expect(result.reply).toMatch(/offline/i);
  });

  it('enforces the daily cap of 25 messages without calling callApi', async () => {
    const callApi = jest.fn();

    const result = await sendCoachMessage({
      message: 'Adjust for leg soreness',
      isOnline: true,
      hasPro: true,
      dailyCount: AI_COACH_DAILY_CAP,
      contextSummary: 'Split: legs',
      callApi,
    });

    expect(AI_COACH_DAILY_CAP).toBe(25);
    expect(callApi).not.toHaveBeenCalled();
    expect(result.incremented).toBe(false);
    expect(result.reason).toBe('daily_cap');
    expect(result.reply).toMatch(/25|limit/i);
  });

  it('calls callApi and increments count for Online Pro users under the daily cap', async () => {
    const callApi = jest
      .fn()
      .mockResolvedValue('Focus on controlled eccentric reps today.');

    const result = await sendCoachMessage({
      message: 'Why this workout?',
      isOnline: true,
      hasPro: true,
      dailyCount: 3,
      contextSummary: 'Split: push',
      callApi,
    });

    expect(callApi).toHaveBeenCalledTimes(1);
    expect(callApi).toHaveBeenCalledWith({
      message: 'Why this workout?',
      contextSummary: 'Split: push',
    });
    expect(result).toEqual({
      reply: 'Focus on controlled eccentric reps today.',
      incremented: true,
      reason: 'ok',
    });
  });

  it('builds a concise context summary from recommendation, calories, and sessions', () => {
    const calories: CalorieSnapshot = {
      date: '2026-12-04',
      activeCalories: 480,
      restingCalories: 1620,
      intakeCalories: 2300,
      source: 'health_connect',
      syncedAt: 1796390400000,
    };
    const recentSessions: WorkoutSession[] = [
      {
        id: 'sess-1',
        startedAt: 1796300000000,
        endedAt: 1796303600000,
        mode: 'recommended',
        primaryMuscles: ['back', 'arms'],
        syncStatus: 'pending_sync',
      },
    ];

    const summary = buildCoachContextSummary({
      recommendation: {
        recommendedSplitTag: 'push',
        reason: 'Back recovered; chest and shoulders are fresh.',
      },
      calories,
      recentSessions,
    });

    expect(summary).toContain('push');
    expect(summary).toContain('480');
    expect(summary).toContain('1620');
    expect(summary).toContain('2300');
    expect(summary).toContain('back');
  });
});

describe('cloudSync service', () => {
  const pendingRow = {
    id: 'sess-101',
    started_at: 1796390000000,
    ended_at: 1796393600000,
    mode: 'recommended' as const,
    primary_muscles: JSON.stringify(['chest', 'shoulders']),
    calorie_context: 'mode:standard|active:400|resting:1600',
    notes: null,
    sync_status: 'pending_sync' as const,
  };

  function createMockDb(rows: typeof pendingRow[]): SQLiteExecutor {
    return {
      execAsync: jest.fn().mockResolvedValue(undefined),
      getFirstAsync: jest.fn().mockResolvedValue(null),
      getAllAsync: jest.fn().mockResolvedValue(rows),
      runAsync: jest.fn().mockResolvedValue({ lastInsertRowId: 1, changes: 1 }),
    };
  }

  it('skips sync when offline', async () => {
    const db = createMockDb([pendingRow]);
    const uploadSessions = jest.fn();

    const result = await syncPendingSessions({
      db,
      isOnline: false,
      hasPro: true,
      uploadSessions,
    });

    expect(result).toEqual({ syncedCount: 0, skippedReason: 'offline' });
    expect(uploadSessions).not.toHaveBeenCalled();
  });

  it('skips sync when user is not Online Pro', async () => {
    const db = createMockDb([pendingRow]);
    const uploadSessions = jest.fn();

    const result = await syncPendingSessions({
      db,
      isOnline: true,
      hasPro: false,
      uploadSessions,
    });

    expect(result).toEqual({ syncedCount: 0, skippedReason: 'not_pro' });
    expect(uploadSessions).not.toHaveBeenCalled();
  });

  it('uploads pending sessions and marks them synced when online and Pro', async () => {
    const db = createMockDb([pendingRow]);
    const uploadSessions = jest.fn().mockResolvedValue(undefined);

    const result = await syncPendingSessions({
      db,
      isOnline: true,
      hasPro: true,
      uploadSessions,
    });

    expect(uploadSessions).toHaveBeenCalledTimes(1);
    expect(uploadSessions).toHaveBeenCalledWith([
      {
        id: 'sess-101',
        startedAt: 1796390000000,
        endedAt: 1796393600000,
        mode: 'recommended',
        primaryMuscles: ['chest', 'shoulders'],
        calorieContext: 'mode:standard|active:400|resting:1600',
        notes: undefined,
        syncStatus: 'pending_sync',
      },
    ]);
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("sync_status = 'synced'"),
      ['sess-101']
    );
    expect(result).toEqual({ syncedCount: 1 });
  });
});

describe('entitlements service', () => {
  it('purchases Online Pro and caches the unlocked entitlement in SQLite', async () => {
    let cachedRow: {
      online_pro_unlocked: number;
      purchase_token: string | null;
      verified_at: number | null;
    } | null = null;

    const db: SQLiteExecutor = {
      execAsync: jest.fn().mockResolvedValue(undefined),
      getFirstAsync: jest.fn(async () => cachedRow as never),
      runAsync: jest.fn(async (_sql: string, params?: unknown[]) => {
        if (params && params.length >= 3) {
          cachedRow = {
            online_pro_unlocked: Number(params[0]),
            purchase_token: (params[1] as string | null) ?? null,
            verified_at: (params[2] as number | null) ?? null,
          };
        }
        return { lastInsertRowId: 1, changes: 1 };
      }),
    };

    expect(ONLINE_PRO_ENTITLEMENT_ID).toBe('online_pro_lifetime');

    const initial = await getCachedEntitlement(db);
    expect(initial).toEqual({ onlineProUnlocked: false });

    const state = await purchaseOnlinePro({
      db,
      nowMs: 1796390500000,
      purchasePackage: async () => ({
        unlocked: true,
        purchaseToken: 'rc_token_abc123',
      }),
    });

    expect(state).toEqual({
      onlineProUnlocked: true,
      purchaseToken: 'rc_token_abc123',
      verifiedAt: 1796390500000,
    });

    const reloaded = await getCachedEntitlement(db);
    expect(reloaded).toEqual(state);
  });

  it('creates a RevenueCat purchaser safely in Node/Jest without crashing', () => {
    const purchaser = createRevenueCatPurchaser('test-api-key');
    expect(typeof purchaser).toBe('function');
  });
});
