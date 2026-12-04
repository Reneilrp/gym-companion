import { SEED_EXERCISES } from '../../db/seedExercises';
import { CalorieSnapshot, UserProfile, WorkoutSession } from '../../types/domain';
import {
  evaluateCustomOverride,
  recommendNextWorkout,
} from '../recommendationEngine';

const HOUR_MS = 3600_000;
const NOW_MS = 1_700_000_000_000;

const baseProfile: UserProfile = {
  id: 'user-1',
  goal: 'maintain',
  experience: 'intermediate',
  preferredSplit: 'PPL',
  dailyCalorieTarget: 2400,
};

describe('recommendNextWorkout', () => {
  it('returns a starter Push workout with >= 4 exercises when history and calories are empty', () => {
    const rec = recommendNextWorkout({
      profile: baseProfile,
      calories: null,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(rec.recommendedSplitTag).toBe('push');
    expect(rec.targetMuscles).toEqual(['chest', 'shoulders', 'arms']);
    expect(rec.exercises.length).toBeGreaterThanOrEqual(4);
    expect(rec.intensityMode).toBe('standard');
    expect(rec.restAdjustmentSec).toBe(0);
    expect(rec.reason.length).toBeGreaterThan(0);
  });

  it('excludes legs and recommends push or pull when Leg Day was 20 hours ago, mentioning Legs in reason', () => {
    const legSession: WorkoutSession = {
      id: 'sess-legs',
      startedAt: NOW_MS - 20 * HOUR_MS,
      endedAt: NOW_MS - 19 * HOUR_MS,
      mode: 'recommended',
      primaryMuscles: ['legs', 'core'],
      syncStatus: 'local_only',
    };

    const rec = recommendNextWorkout({
      profile: baseProfile,
      calories: null,
      recentSessions: [legSession],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(['push', 'pull']).toContain(rec.recommendedSplitTag);
    expect(rec.targetMuscles).not.toContain('legs');
    expect(rec.reason).toMatch(/Legs/i);
    expect(rec.exercises.every((ex) => ex.primaryMuscle !== 'legs')).toBe(true);
  });

  it('reduces volume and adds +30s rest on steep calorie deficit (netDelta < -500)', () => {
    const calories: CalorieSnapshot = {
      date: '2026-12-04',
      restingCalories: 1800,
      activeCalories: 600,
      intakeCalories: 1700, // netDelta = 1700 - 2400 = -700 < -500
      source: 'health_connect',
      syncedAt: NOW_MS,
    };

    const standardRec = recommendNextWorkout({
      profile: baseProfile,
      calories: null,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    const deficitRec = recommendNextWorkout({
      profile: baseProfile,
      calories,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(deficitRec.intensityMode).toBe('moderate_deficit');
    expect(deficitRec.restAdjustmentSec).toBe(30);
    expect(deficitRec.exercises.length).toBeLessThan(standardRec.exercises.length);
    expect(deficitRec.exercises.length).toBe(4);
  });

  it('supports surplus_overload when netDelta > 250', () => {
    const calories: CalorieSnapshot = {
      date: '2026-12-04',
      restingCalories: 1800,
      activeCalories: 400,
      intakeCalories: 2600, // netDelta = +400 > 250
      source: 'healthkit',
      syncedAt: NOW_MS,
    };

    const rec = recommendNextWorkout({
      profile: { ...baseProfile, goal: 'bulk' },
      calories,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(rec.intensityMode).toBe('surplus_overload');
    expect(rec.restAdjustmentSec).toBe(0);
  });

  it('supports Upper/Lower and Full Body splits', () => {
    const upperSession: WorkoutSession = {
      id: 'sess-upper',
      startedAt: NOW_MS - 18 * HOUR_MS,
      mode: 'recommended',
      primaryMuscles: ['chest', 'back', 'shoulders', 'arms'],
      syncStatus: 'local_only',
    };

    const upperLowerRec = recommendNextWorkout({
      profile: { ...baseProfile, preferredSplit: 'Upper/Lower' },
      calories: null,
      recentSessions: [upperSession],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(upperLowerRec.recommendedSplitTag).toBe('lower');
    expect(upperLowerRec.targetMuscles).toEqual(['legs', 'core']);

    const fullBodyRec = recommendNextWorkout({
      profile: { ...baseProfile, preferredSplit: 'Full Body' },
      calories: null,
      recentSessions: [],
      exercises: SEED_EXERCISES,
      nowMs: NOW_MS,
    });

    expect(fullBodyRec.recommendedSplitTag).toBe('full_body');
    expect(fullBodyRec.exercises.length).toBeGreaterThanOrEqual(4);
  });
});

describe('evaluateCustomOverride', () => {
  it('warns when Legs were trained 18 hours ago', () => {
    const recentSessions: WorkoutSession[] = [
      {
        id: 'sess-1',
        startedAt: NOW_MS - 18 * HOUR_MS,
        mode: 'recommended',
        primaryMuscles: ['legs'],
        syncStatus: 'local_only',
      },
    ];

    const result = evaluateCustomOverride(['legs'], recentSessions, NOW_MS);

    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toMatch(/Legs/i);
    expect(result.warnings[0]).toMatch(/18h/);
  });

  it('returns empty warnings when > 36 hours have passed', () => {
    const recentSessions: WorkoutSession[] = [
      {
        id: 'sess-1',
        startedAt: NOW_MS - 40 * HOUR_MS,
        mode: 'recommended',
        primaryMuscles: ['legs'],
        syncStatus: 'local_only',
      },
    ];

    const result = evaluateCustomOverride(['legs'], recentSessions, NOW_MS);

    expect(result.warnings).toEqual([]);
  });
});
