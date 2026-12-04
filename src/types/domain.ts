export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'legs' | 'arms' | 'core';

export type SplitType = 'PPL' | 'Upper/Lower' | 'Full Body' | 'Custom';

export type ExerciseCategory = 'compound' | 'isolation' | 'cardio';

export interface UserProfile {
  id: string;
  goal: 'cut' | 'maintain' | 'bulk';
  experience: 'beginner' | 'intermediate' | 'advanced';
  preferredSplit: SplitType;
  dailyCalorieTarget: number;
}

export interface CalorieSnapshot {
  date: string;
  activeCalories: number;
  restingCalories: number;
  intakeCalories?: number;
  source: 'health_connect' | 'healthkit' | 'manual';
  syncedAt: number;
}

export interface Exercise {
  id: string;
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  category: ExerciseCategory;
  defaultRestSec: number;
}

export interface WorkoutSession {
  id: string;
  startedAt: number;
  endedAt?: number;
  mode: 'recommended' | 'user_custom';
  primaryMuscles: MuscleGroup[];
  calorieContext?: string;
  notes?: string;
  syncStatus: 'local_only' | 'pending_sync' | 'synced';
}

export interface WorkoutSet {
  id: string;
  sessionId: string;
  exerciseId: string;
  setNumber: number;
  weight: number;
  reps: number;
  rpe?: number;
  restTakenSec?: number;
  completedAt: number;
}

export interface EntitlementState {
  onlineProUnlocked: boolean;
  purchaseToken?: string;
  verifiedAt?: number;
}

export interface SQLiteExecutor {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  getAllAsync?<T>(sql: string, params?: unknown[]): Promise<T[]>;
  runAsync(
    sql: string,
    params?: unknown[]
  ): Promise<{ lastInsertRowId: number; changes: number }>;
}
