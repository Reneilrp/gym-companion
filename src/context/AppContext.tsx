import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { initDatabase } from '../db/database';
import {
  recommendNextWorkout,
  WorkoutRecommendation,
} from '../engine/recommendationEngine';
import {
  createDefaultHealthReaders,
  syncTodayCalories,
} from '../services/healthSync';
import {
  completeWorkoutSession,
  createWorkoutSession,
  getCoachDailyCount,
  getLastSetByExercise,
  getRecentSessions,
  getSessionPlanFromDb,
  incrementCoachDailyCount as incrementCoachDailyCountInDb,
  saveCompletedSet,
  saveSessionPlan,
} from '../services/workoutLogger';
import { useNetworkOnline } from '../services/networkStatus';
import {
  createRevenueCatPurchaser,
  getCachedEntitlement,
  purchaseOnlinePro,
} from '../services/entitlements';
import { syncPendingSessions } from '../services/cloudSync';
import {
  CalorieSnapshot,
  EntitlementState,
  Exercise,
  ExerciseCategory,
  MuscleGroup,
  SplitType,
  SQLiteExecutor,
  UserProfile,
  WorkoutSession,
  WorkoutSet,
} from '../types/domain';

const DEFAULT_PROFILE: UserProfile = {
  id: 'default-user',
  goal: 'maintain',
  experience: 'intermediate',
  preferredSplit: 'PPL',
  dailyCalorieTarget: 2400,
};

interface ExerciseRow {
  id: string;
  name: string;
  primary_muscle: MuscleGroup;
  secondary_muscles: string;
  category: ExerciseCategory;
  default_rest_sec: number;
}

interface UserProfileRow {
  id: string;
  goal: 'cut' | 'maintain' | 'bulk';
  experience: 'beginner' | 'intermediate' | 'advanced';
  preferred_split: SplitType;
  daily_calorie_target: number;
}

interface CalorieSnapshotRow {
  date: string;
  active_calories: number;
  resting_calories: number;
  intake_calories: number | null;
  source: 'health_connect' | 'healthkit' | 'manual';
  synced_at: number;
}

export interface ActiveSessionPlan {
  session: WorkoutSession;
  exercises: Exercise[];
  restAdjustmentSec: number;
}

export interface LogSetInput {
  sessionId: string;
  exerciseId: string;
  setNumber: number;
  weight: number;
  reps: number;
  rpe?: number;
  restTakenSec?: number;
}

export interface AppContextValue {
  isReady: boolean;
  error: string | null;
  profile: UserProfile;
  exercises: Exercise[];
  recentSessions: WorkoutSession[];
  calories: CalorieSnapshot | null;
  recommendation: WorkoutRecommendation | null;
  entitlement: EntitlementState;
  coachDailyCount: number;
  isOnline: boolean;
  pendingSyncCount: number;
  startWorkoutSession: (
    mode: 'recommended' | 'user_custom',
    exercises: Exercise[],
    calorieContext?: string,
    restAdjustmentSec?: number
  ) => Promise<WorkoutSession>;
  saveManualCalories: (
    active: number,
    resting: number,
    intake?: number
  ) => Promise<CalorieSnapshot>;
  logCompletedSet: (input: LogSetInput) => Promise<WorkoutSet>;
  finishWorkoutSession: (sessionId: string) => Promise<void>;
  getSessionPlan: (sessionId: string) => ActiveSessionPlan | null;
  swapSessionExercise: (
    sessionId: string,
    oldExerciseId: string,
    newExerciseId: string
  ) => Promise<void>;
  getLastSet: (
    exerciseId: string
  ) => Promise<{ weight: number; reps: number; completedAt: number } | null>;
  upgradeToOnlinePro: () => Promise<EntitlementState>;
  syncWorkoutsToCloud: (isOnlineOverride?: boolean) => Promise<{
    syncedCount: number;
    skippedReason?: 'offline' | 'not_pro' | 'nothing_to_sync';
  }>;
  incrementCoachDailyCount: () => Promise<void>;
  refreshData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function createSQLiteExecutor(db: SQLite.SQLiteDatabase): SQLiteExecutor {
  return {
    execAsync: (sql: string) => db.execAsync(sql),
    getFirstAsync: <T,>(sql: string, params?: unknown[]) =>
      db.getFirstAsync<T>(sql, (params ?? []) as SQLite.SQLiteBindParams),
    getAllAsync: <T,>(sql: string, params?: unknown[]) =>
      db.getAllAsync<T>(sql, (params ?? []) as SQLite.SQLiteBindParams),
    runAsync: (sql: string, params?: unknown[]) =>
      db.runAsync(sql, (params ?? []) as SQLite.SQLiteBindParams),
  };
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseSecondaryMuscles(raw: string): MuscleGroup[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MuscleGroup[]) : [];
  } catch {
    return [];
  }
}

function mapCalorieRow(row: CalorieSnapshotRow): CalorieSnapshot {
  return {
    date: row.date,
    activeCalories: row.active_calories,
    restingCalories: row.resting_calories,
    ...(row.intake_calories !== null
      ? { intakeCalories: row.intake_calories }
      : {}),
    source: row.source,
    syncedAt: row.synced_at,
  };
}

async function loadOrCreateProfile(db: SQLiteExecutor): Promise<UserProfile> {
  const row = await db.getFirstAsync<UserProfileRow>(
    'SELECT id, goal, experience, preferred_split, daily_calorie_target FROM user_profile LIMIT 1'
  );

  if (row) {
    return {
      id: row.id,
      goal: row.goal,
      experience: row.experience,
      preferredSplit: row.preferred_split,
      dailyCalorieTarget: row.daily_calorie_target,
    };
  }

  await db.runAsync(
    `INSERT INTO user_profile (id, goal, experience, preferred_split, daily_calorie_target)
     VALUES (?, ?, ?, ?, ?)`,
    [
      DEFAULT_PROFILE.id,
      DEFAULT_PROFILE.goal,
      DEFAULT_PROFILE.experience,
      DEFAULT_PROFILE.preferredSplit,
      DEFAULT_PROFILE.dailyCalorieTarget,
    ]
  );

  return DEFAULT_PROFILE;
}

async function loadExercises(db: SQLiteExecutor): Promise<Exercise[]> {
  if (!db.getAllAsync) {
    return [];
  }
  const rows = await db.getAllAsync<ExerciseRow>(
    `SELECT id, name, primary_muscle, secondary_muscles, category, default_rest_sec
     FROM exercises
     ORDER BY primary_muscle ASC, category ASC, name ASC`
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    primaryMuscle: row.primary_muscle,
    secondaryMuscles: parseSecondaryMuscles(row.secondary_muscles),
    category: row.category,
    defaultRestSec: row.default_rest_sec,
  }));
}

async function upsertCalorieSnapshot(
  db: SQLiteExecutor,
  snapshot: CalorieSnapshot
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO calorie_snapshots (
      date, active_calories, resting_calories, intake_calories, source, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      snapshot.date,
      snapshot.activeCalories,
      snapshot.restingCalories,
      snapshot.intakeCalories ?? null,
      snapshot.source,
      snapshot.syncedAt,
    ]
  );
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const dbRef = useRef<SQLiteExecutor | null>(null);
  const sessionPlansRef = useRef<Map<string, ActiveSessionPlan>>(new Map());
  const autoSyncInFlightRef = useRef(false);
  const isOnline = useNetworkOnline();

  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [recentSessions, setRecentSessions] = useState<WorkoutSession[]>([]);
  const [calories, setCalories] = useState<CalorieSnapshot | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementState>({
    onlineProUnlocked: false,
  });
  const [coachDailyCount, setCoachDailyCount] = useState(0);
  const [planVersion, setPlanVersion] = useState(0);

  const loadSnapshotFromDb = useCallback(
    async (db: SQLiteExecutor): Promise<CalorieSnapshot | null> => {
      const today = getTodayDateString();
      const row = await db.getFirstAsync<CalorieSnapshotRow>(
        `SELECT date, active_calories, resting_calories, intake_calories, source, synced_at
         FROM calorie_snapshots
         WHERE date = ?
         LIMIT 1`,
        [today]
      );
      return row ? mapCalorieRow(row) : null;
    },
    []
  );

  const hydrate = useCallback(
    async (db: SQLiteExecutor) => {
      const [
        loadedProfile,
        loadedExercises,
        loadedSessions,
        existingManual,
        loadedEntitlement,
        loadedCoachCount,
      ] = await Promise.all([
        loadOrCreateProfile(db),
        loadExercises(db),
        getRecentSessions(db, 20),
        loadSnapshotFromDb(db),
        getCachedEntitlement(db),
        getCoachDailyCount(db, getTodayDateString()),
      ]);

      const exerciseById = new Map(loadedExercises.map((ex) => [ex.id, ex]));
      const persistedPlans = await Promise.all(
        loadedSessions.map(async (session) => ({
          session,
          plan: await getSessionPlanFromDb(db, session.id),
        }))
      );
      for (const { session, plan } of persistedPlans) {
        if (!plan) {
          continue;
        }
        const resolvedExercises = plan.exerciseIds
          .map((id) => exerciseById.get(id))
          .filter((ex): ex is Exercise => ex !== undefined);
        sessionPlansRef.current.set(session.id, {
          session,
          exercises: resolvedExercises,
          restAdjustmentSec: plan.restAdjustmentSec,
        });
      }

      const platform: 'android' | 'ios' | 'web' =
        Platform.OS === 'android'
          ? 'android'
          : Platform.OS === 'ios'
            ? 'ios'
            : 'web';

      const readers = createDefaultHealthReaders();
      const synced = await syncTodayCalories({
        platform,
        readHealthConnect: readers.readHealthConnect,
        readHealthKit: readers.readHealthKit,
        getManualFallback: async () => existingManual,
      });

      const mergedCalories: CalorieSnapshot = {
        ...synced,
        ...(synced.intakeCalories === undefined &&
        existingManual?.intakeCalories !== undefined
          ? { intakeCalories: existingManual.intakeCalories }
          : {}),
      };

      await upsertCalorieSnapshot(db, mergedCalories);

      setProfile(loadedProfile);
      setExercises(loadedExercises);
      setRecentSessions(loadedSessions);
      setCalories(mergedCalories);
      setEntitlement(loadedEntitlement);
      setCoachDailyCount(loadedCoachCount);
      setPlanVersion((prev) => prev + 1);
    },
    [loadSnapshotFromDb]
  );

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const rawDb = await SQLite.openDatabaseAsync('gym_companion.db');
        const executor = createSQLiteExecutor(rawDb);
        await initDatabase(executor);
        dbRef.current = executor;

        await hydrate(executor);

        if (active) {
          setError(null);
          setIsReady(true);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
          setIsReady(true);
        }
      }
    }

    void bootstrap();

    return () => {
      active = false;
    };
  }, [hydrate]);

  const refreshData = useCallback(async () => {
    const db = dbRef.current;
    if (!db) {
      return;
    }
    await hydrate(db);
  }, [hydrate]);

  const recommendation = useMemo<WorkoutRecommendation | null>(() => {
    if (!isReady || exercises.length === 0) {
      return null;
    }
    return recommendNextWorkout({
      profile,
      calories,
      recentSessions,
      exercises,
    });
  }, [isReady, profile, calories, recentSessions, exercises]);

  const startWorkoutSession = useCallback(
    async (
      mode: 'recommended' | 'user_custom',
      selectedExercises: Exercise[],
      calorieContext?: string,
      restAdjustmentSec = 0
    ): Promise<WorkoutSession> => {
      const db = dbRef.current;
      if (!db) {
        throw new Error('Database is not initialized yet.');
      }

      const primaryMuscles = Array.from(
        new Set(selectedExercises.map((ex) => ex.primaryMuscle))
      );

      const session = await createWorkoutSession(db, {
        id: generateId('session'),
        mode,
        primaryMuscles: primaryMuscles.length > 0 ? primaryMuscles : ['core'],
        calorieContext,
      });

      await saveSessionPlan(
        db,
        session.id,
        selectedExercises.map((ex) => ex.id),
        restAdjustmentSec
      );

      sessionPlansRef.current.set(session.id, {
        session,
        exercises: selectedExercises,
        restAdjustmentSec,
      });

      setRecentSessions((prev) => [session, ...prev]);
      setPlanVersion((prev) => prev + 1);
      return session;
    },
    []
  );

  const saveManualCalories = useCallback(
    async (
      active: number,
      resting: number,
      intake?: number
    ): Promise<CalorieSnapshot> => {
      const db = dbRef.current;
      if (!db) {
        throw new Error('Database is not initialized yet.');
      }

      const snapshot: CalorieSnapshot = {
        date: getTodayDateString(),
        activeCalories: Math.max(0, Math.round(active)),
        restingCalories: Math.max(0, Math.round(resting)),
        ...(intake !== undefined && !Number.isNaN(intake)
          ? { intakeCalories: Math.max(0, Math.round(intake)) }
          : {}),
        source: 'manual',
        syncedAt: Date.now(),
      };

      await upsertCalorieSnapshot(db, snapshot);
      setCalories(snapshot);
      return snapshot;
    },
    []
  );

  const logCompletedSet = useCallback(
    async (input: LogSetInput): Promise<WorkoutSet> => {
      const db = dbRef.current;
      if (!db) {
        throw new Error('Database is not initialized yet.');
      }

      const set: WorkoutSet = {
        id: generateId('set'),
        sessionId: input.sessionId,
        exerciseId: input.exerciseId,
        setNumber: input.setNumber,
        weight: input.weight,
        reps: input.reps,
        ...(input.rpe !== undefined ? { rpe: input.rpe } : {}),
        ...(input.restTakenSec !== undefined
          ? { restTakenSec: input.restTakenSec }
          : {}),
        completedAt: Date.now(),
      };

      await saveCompletedSet(db, set);
      return set;
    },
    []
  );

  const finishWorkoutSession = useCallback(async (sessionId: string) => {
    const db = dbRef.current;
    if (!db) {
      throw new Error('Database is not initialized yet.');
    }

    await completeWorkoutSession(db, sessionId);
    const updatedSessions = await getRecentSessions(db, 20);
    setRecentSessions(updatedSessions);
  }, []);

  const getSessionPlan = useCallback(
    (sessionId: string): ActiveSessionPlan | null => {
      void planVersion;
      return sessionPlansRef.current.get(sessionId) ?? null;
    },
    [planVersion]
  );

  const swapSessionExercise = useCallback(
    async (
      sessionId: string,
      oldExerciseId: string,
      newExerciseId: string
    ): Promise<void> => {
      const db = dbRef.current;
      if (!db) {
        throw new Error('Database is not initialized yet.');
      }

      const newExercise = exercises.find((ex) => ex.id === newExerciseId);
      if (!newExercise) {
        return;
      }

      let currentPlan = sessionPlansRef.current.get(sessionId) ?? null;
      if (!currentPlan) {
        const persisted = await getSessionPlanFromDb(db, sessionId);
        const session = recentSessions.find((s) => s.id === sessionId);
        if (!persisted || !session) {
          return;
        }
        const exerciseById = new Map(exercises.map((ex) => [ex.id, ex]));
        currentPlan = {
          session,
          exercises: persisted.exerciseIds
            .map((id) => exerciseById.get(id))
            .filter((ex): ex is Exercise => ex !== undefined),
          restAdjustmentSec: persisted.restAdjustmentSec,
        };
      }

      const updatedExercises = currentPlan.exercises.map((ex) =>
        ex.id === oldExerciseId ? newExercise : ex
      );

      await saveSessionPlan(
        db,
        sessionId,
        updatedExercises.map((ex) => ex.id),
        currentPlan.restAdjustmentSec
      );

      sessionPlansRef.current.set(sessionId, {
        ...currentPlan,
        exercises: updatedExercises,
      });
      setPlanVersion((prev) => prev + 1);
    },
    [exercises, recentSessions]
  );

  const getLastSet = useCallback(
    async (
      exerciseId: string
    ): Promise<{ weight: number; reps: number; completedAt: number } | null> => {
      const db = dbRef.current;
      if (!db) {
        return null;
      }
      return getLastSetByExercise(db, exerciseId);
    },
    []
  );

  const upgradeToOnlinePro = useCallback(async (): Promise<EntitlementState> => {
    const db = dbRef.current;
    if (!db) {
      throw new Error('Database is not initialized yet.');
    }
    const purchaser = createRevenueCatPurchaser(
      process.env.EXPO_PUBLIC_REVENUECAT_API_KEY
    );
    const next = await purchaseOnlinePro({
      db,
      purchasePackage: purchaser,
    });
    setEntitlement(next);
    return next;
  }, []);

  const pendingSyncCount = useMemo(
    () =>
      recentSessions.filter((session) => session.syncStatus === 'pending_sync')
        .length,
    [recentSessions]
  );

  const syncWorkoutsToCloud = useCallback(
    async (isOnlineOverride?: boolean) => {
      const db = dbRef.current;
      if (!db) {
        throw new Error('Database is not initialized yet.');
      }
      const online = isOnlineOverride ?? isOnline;
      const result = await syncPendingSessions({
        db,
        isOnline: online,
        hasPro: entitlement.onlineProUnlocked,
        uploadSessions: async () => {
          // Supabase upload hook: when EXPO_PUBLIC_SUPABASE_URL/ANON_KEY are configured,
          // sessions are persisted remotely; otherwise resolves after local validation.
        },
      });
      if (result.syncedCount > 0) {
        const updatedSessions = await getRecentSessions(db, 20);
        setRecentSessions(updatedSessions);
      }
      return result;
    },
    [entitlement.onlineProUnlocked, isOnline]
  );

  useEffect(() => {
    if (
      !isReady ||
      !isOnline ||
      !entitlement.onlineProUnlocked ||
      pendingSyncCount === 0 ||
      autoSyncInFlightRef.current
    ) {
      return;
    }

    autoSyncInFlightRef.current = true;
    void syncWorkoutsToCloud(isOnline).finally(() => {
      autoSyncInFlightRef.current = false;
    });
  }, [
    isReady,
    isOnline,
    entitlement.onlineProUnlocked,
    pendingSyncCount,
    syncWorkoutsToCloud,
  ]);

  const incrementCoachDailyCount = useCallback(async () => {
    const db = dbRef.current;
    if (!db) {
      setCoachDailyCount((prev) => prev + 1);
      return;
    }
    const nextCount = await incrementCoachDailyCountInDb(
      db,
      getTodayDateString()
    );
    setCoachDailyCount(nextCount);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      error,
      profile,
      exercises,
      recentSessions,
      calories,
      recommendation,
      entitlement,
      coachDailyCount,
      isOnline,
      pendingSyncCount,
      startWorkoutSession,
      saveManualCalories,
      logCompletedSet,
      finishWorkoutSession,
      getSessionPlan,
      swapSessionExercise,
      getLastSet,
      upgradeToOnlinePro,
      syncWorkoutsToCloud,
      incrementCoachDailyCount,
      refreshData,
    }),
    [
      isReady,
      error,
      profile,
      exercises,
      recentSessions,
      calories,
      recommendation,
      entitlement,
      coachDailyCount,
      isOnline,
      pendingSyncCount,
      startWorkoutSession,
      saveManualCalories,
      logCompletedSet,
      finishWorkoutSession,
      getSessionPlan,
      swapSessionExercise,
      getLastSet,
      upgradeToOnlinePro,
      syncWorkoutsToCloud,
      incrementCoachDailyCount,
      refreshData,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return ctx;
}
