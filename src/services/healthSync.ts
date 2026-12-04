import { CalorieSnapshot } from '../types/domain';

export type HealthCaloriesReading = {
  active: number;
  resting: number;
};

export interface SyncTodayCaloriesDeps {
  platform: 'android' | 'ios' | 'web';
  dateStr?: string;
  nowMs?: number;
  readHealthConnect?: () => Promise<HealthCaloriesReading>;
  readHealthKit?: () => Promise<HealthCaloriesReading>;
  getManualFallback: () => Promise<CalorieSnapshot | null>;
}

function getTodayDateString(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getTodayTimeRange(): { startTime: string; endTime: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  return {
    startTime: start.toISOString(),
    endTime: end.toISOString(),
  };
}

/**
 * Syncs today's active and resting calories from platform health sensors
 * (Health Connect on Android, HealthKit on iOS), falling back to manual
 * snapshots or a zeroed manual snapshot on error/unavailable platforms.
 */
export async function syncTodayCalories(
  deps: SyncTodayCaloriesDeps
): Promise<CalorieSnapshot> {
  const nowMs = deps.nowMs ?? Date.now();
  const dateStr = deps.dateStr ?? getTodayDateString(nowMs);

  const platformConfig: Partial<
    Record<
      SyncTodayCaloriesDeps['platform'],
      {
        reader?: () => Promise<HealthCaloriesReading>;
        source: 'health_connect' | 'healthkit';
      }
    >
  > = {
    android: { reader: deps.readHealthConnect, source: 'health_connect' },
    ios: { reader: deps.readHealthKit, source: 'healthkit' },
  };

  const config = platformConfig[deps.platform];
  if (config?.reader) {
    try {
      const reading = await config.reader();
      return {
        date: dateStr,
        activeCalories: reading.active,
        restingCalories: reading.resting,
        source: config.source,
        syncedAt: nowMs,
      };
    } catch {
      // Fall through to manual fallback on permission denial or native errors.
    }
  }

  const fallback = await deps.getManualFallback();
  if (fallback) {
    return fallback;
  }

  return {
    date: dateStr,
    activeCalories: 0,
    restingCalories: 0,
    source: 'manual',
    syncedAt: nowMs,
  };
}

/**
 * Creates lazy platform health readers wrapping `react-native-health-connect`
 * and `react-native-health` via dynamic `require` inside try/catch so Node/Jest
 * environments never crash on native module imports.
 */
export function createDefaultHealthReaders(): {
  readHealthConnect: () => Promise<HealthCaloriesReading>;
  readHealthKit: () => Promise<HealthCaloriesReading>;
} {
  const readHealthConnect = async (): Promise<HealthCaloriesReading> => {
    let healthConnect: typeof import('react-native-health-connect');
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      healthConnect = require('react-native-health-connect');
    } catch (err) {
      throw new Error(
        `react-native-health-connect unavailable: ${String(err)}`
      );
    }

    const initialized = await healthConnect.initialize();
    if (!initialized) {
      throw new Error('Failed to initialize Health Connect');
    }

    await healthConnect.requestPermission([
      { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
      { accessType: 'read', recordType: 'BasalMetabolicRate' },
    ]);

    const { startTime, endTime } = getTodayTimeRange();
    const timeRangeFilter = {
      operator: 'between' as const,
      startTime,
      endTime,
    };

    const [activeResult, basalResult] = await Promise.all([
      healthConnect.readRecords('ActiveCaloriesBurned', { timeRangeFilter }),
      healthConnect.readRecords('BasalMetabolicRate', { timeRangeFilter }),
    ]);

    const active = activeResult.records.reduce(
      (sum, rec) => sum + (rec.energy?.inKilocalories ?? 0),
      0
    );
    const resting = basalResult.records.reduce(
      (sum, rec) => sum + (rec.basalMetabolicRate?.inKilocaloriesPerDay ?? 0),
      0
    );

    return {
      active: Math.round(active),
      resting: Math.round(resting),
    };
  };

  const readHealthKit = async (): Promise<HealthCaloriesReading> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let AppleHealthKit: any;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('react-native-health');
      AppleHealthKit = mod?.default ?? mod;
    } catch (err) {
      throw new Error(`react-native-health unavailable: ${String(err)}`);
    }

    if (!AppleHealthKit || typeof AppleHealthKit.initHealthKit !== 'function') {
      throw new Error('AppleHealthKit native module unavailable');
    }

    const permissions = {
      permissions: {
        read: [
          AppleHealthKit.Constants?.Permissions?.ActiveEnergyBurned ??
            'ActiveEnergyBurned',
          AppleHealthKit.Constants?.Permissions?.BasalEnergyBurned ??
            'BasalEnergyBurned',
        ],
        write: [],
      },
    };

    await new Promise<void>((resolve, reject) => {
      AppleHealthKit.initHealthKit(permissions, (error: string) => {
        if (error) {
          reject(new Error(error));
          return;
        }
        resolve();
      });
    });

    const { startTime, endTime } = getTodayTimeRange();
    const options = { startDate: startTime, endDate: endTime };

    const readSamples = (methodName: string): Promise<number> =>
      new Promise((resolve, reject) => {
        const fn = AppleHealthKit[methodName];
        if (typeof fn !== 'function') {
          resolve(0);
          return;
        }
        fn(
          options,
          (err: string, results: Array<{ value?: number }> = []) => {
            if (err) {
              reject(new Error(err));
              return;
            }
            const total = results.reduce(
              (sum, sample) => sum + (sample.value ?? 0),
              0
            );
            resolve(Math.round(total));
          }
        );
      });

    const [active, resting] = await Promise.all([
      readSamples('getActiveEnergyBurned'),
      readSamples('getBasalEnergyBurned'),
    ]);

    return { active, resting };
  };

  return { readHealthConnect, readHealthKit };
}
