import { CalorieSnapshot } from '../../types/domain';
import {
  createDefaultHealthReaders,
  syncTodayCalories,
} from '../healthSync';

describe('syncTodayCalories', () => {
  const dateStr = '2026-12-04';
  const nowMs = 1796390400000;

  it('returns Health Connect snapshot on Android when readHealthConnect succeeds', async () => {
    const getManualFallback = jest.fn().mockResolvedValue(null);
    const readHealthConnect = jest
      .fn()
      .mockResolvedValue({ active: 520, resting: 1650 });

    const result = await syncTodayCalories({
      platform: 'android',
      dateStr,
      nowMs,
      readHealthConnect,
      getManualFallback,
    });

    expect(readHealthConnect).toHaveBeenCalledTimes(1);
    expect(getManualFallback).not.toHaveBeenCalled();
    expect(result).toEqual({
      date: dateStr,
      activeCalories: 520,
      restingCalories: 1650,
      source: 'health_connect',
      syncedAt: nowMs,
    });
  });

  it('returns HealthKit snapshot on iOS when readHealthKit succeeds', async () => {
    const getManualFallback = jest.fn().mockResolvedValue(null);
    const readHealthKit = jest
      .fn()
      .mockResolvedValue({ active: 410, resting: 1580 });

    const result = await syncTodayCalories({
      platform: 'ios',
      dateStr,
      nowMs,
      readHealthKit,
      getManualFallback,
    });

    expect(readHealthKit).toHaveBeenCalledTimes(1);
    expect(getManualFallback).not.toHaveBeenCalled();
    expect(result).toEqual({
      date: dateStr,
      activeCalories: 410,
      restingCalories: 1580,
      source: 'healthkit',
      syncedAt: nowMs,
    });
  });

  it('falls back to getManualFallback when health reader throws permission denied or error', async () => {
    const manualSnapshot: CalorieSnapshot = {
      date: dateStr,
      activeCalories: 300,
      restingCalories: 1500,
      intakeCalories: 2100,
      source: 'manual',
      syncedAt: nowMs - 1000,
    };
    const getManualFallback = jest.fn().mockResolvedValue(manualSnapshot);
    const readHealthConnect = jest
      .fn()
      .mockRejectedValue(new Error('Permission denied'));

    const result = await syncTodayCalories({
      platform: 'android',
      dateStr,
      nowMs,
      readHealthConnect,
      getManualFallback,
    });

    expect(readHealthConnect).toHaveBeenCalledTimes(1);
    expect(getManualFallback).toHaveBeenCalledTimes(1);
    expect(result).toEqual(manualSnapshot);
  });

  it('returns zeroed manual snapshot when both health reader fails and getManualFallback returns null', async () => {
    const getManualFallback = jest.fn().mockResolvedValue(null);
    const readHealthKit = jest
      .fn()
      .mockRejectedValue(new Error('HealthKit unavailable'));

    const result = await syncTodayCalories({
      platform: 'ios',
      dateStr,
      nowMs,
      readHealthKit,
      getManualFallback,
    });

    expect(readHealthKit).toHaveBeenCalledTimes(1);
    expect(getManualFallback).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      date: dateStr,
      activeCalories: 0,
      restingCalories: 0,
      source: 'manual',
      syncedAt: nowMs,
    });
  });

  it('falls back to manual on web or when platform reader is missing', async () => {
    const manualSnapshot: CalorieSnapshot = {
      date: dateStr,
      activeCalories: 250,
      restingCalories: 1600,
      source: 'manual',
      syncedAt: nowMs,
    };
    const getManualFallback = jest.fn().mockResolvedValue(manualSnapshot);

    const webResult = await syncTodayCalories({
      platform: 'web',
      dateStr,
      nowMs,
      getManualFallback,
    });
    expect(webResult).toEqual(manualSnapshot);

    const missingReaderResult = await syncTodayCalories({
      platform: 'android',
      dateStr,
      nowMs,
      getManualFallback,
    });
    expect(missingReaderResult).toEqual(manualSnapshot);
  });
});

describe('createDefaultHealthReaders', () => {
  it('returns readHealthConnect and readHealthKit functions that do not crash at creation in Node/Jest', () => {
    const readers = createDefaultHealthReaders();
    expect(typeof readers.readHealthConnect).toBe('function');
    expect(typeof readers.readHealthKit).toBe('function');
  });
});
