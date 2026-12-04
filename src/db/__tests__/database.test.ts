import { initDatabase } from '../database';
import { SEED_EXERCISES } from '../seedExercises';
import { MuscleGroup, SQLiteExecutor } from '../../types/domain';

class MockSQLiteExecutor implements SQLiteExecutor {
  public execCalls: string[] = [];
  public runCalls: Array<{ sql: string; params?: unknown[] }> = [];
  private exerciseCount: number;

  constructor(initialExerciseCount = 0) {
    this.exerciseCount = initialExerciseCount;
  }

  async execAsync(sql: string): Promise<void> {
    this.execCalls.push(sql);
  }

  async getFirstAsync<T>(_sql: string, _params?: unknown[]): Promise<T | null> {
    return { count: this.exerciseCount } as T;
  }

  async runAsync(
    sql: string,
    params?: unknown[]
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    this.runCalls.push({ sql, params });
    if (sql.includes('INSERT INTO exercises')) {
      this.exerciseCount += 1;
    }
    return { lastInsertRowId: this.runCalls.length, changes: 1 };
  }
}

describe('initDatabase and seedExercises', () => {
  it('creates all 6 required tables', async () => {
    const db = new MockSQLiteExecutor(0);
    await initDatabase(db);

    const expectedTables = [
      'user_profile',
      'calorie_snapshots',
      'exercises',
      'workout_sessions',
      'workout_sets',
      'entitlements',
      'coach_usage',
      'session_plans',
    ];

    const joinedSql = db.execCalls.join('\n');
    for (const table of expectedTables) {
      expect(joinedSql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(db.execCalls).toHaveLength(8);
  });

  it('seeds at least 30 exercises covering all 6 muscle groups', () => {
    expect(SEED_EXERCISES.length).toBeGreaterThanOrEqual(30);

    const allMuscleGroups: MuscleGroup[] = [
      'chest',
      'back',
      'shoulders',
      'legs',
      'arms',
      'core',
    ];
    const represented = new Set(SEED_EXERCISES.map((ex) => ex.primaryMuscle));

    for (const muscle of allMuscleGroups) {
      expect(represented.has(muscle)).toBe(true);
    }
  });

  it('inserts all seed exercises when exercises table is empty', async () => {
    const db = new MockSQLiteExecutor(0);
    await initDatabase(db);

    expect(db.runCalls).toHaveLength(SEED_EXERCISES.length);
  });

  it('skips seeding when exercises already has rows (count > 0)', async () => {
    const db = new MockSQLiteExecutor(12);
    await initDatabase(db);

    expect(db.runCalls).toHaveLength(0);
  });
});
