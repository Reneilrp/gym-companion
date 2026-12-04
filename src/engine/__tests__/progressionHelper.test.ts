import {
  calculateBarbellPlates,
  suggestNextTarget,
} from '../progressionHelper';

describe('calculateBarbellPlates', () => {
  it('returns bar only when target weight is at or below bar weight', () => {
    expect(calculateBarbellPlates(20)).toEqual({
      perSide: [],
      remainderKg: 0,
      label: 'Bar only (20 kg)',
    });

    expect(calculateBarbellPlates(15)).toEqual({
      perSide: [],
      remainderKg: 0,
      label: 'Bar only (20 kg)',
    });

    expect(calculateBarbellPlates(15, 15)).toEqual({
      perSide: [],
      remainderKg: 0,
      label: 'Bar only (15 kg)',
    });
  });

  it('computes 100 kg as two 20 kg plates per side', () => {
    expect(calculateBarbellPlates(100)).toEqual({
      perSide: [20, 20],
      remainderKg: 0,
      label: 'Per side: 20 + 20 kg',
    });
  });

  it('computes 65 kg as 20 + 2.5 kg per side', () => {
    expect(calculateBarbellPlates(65)).toEqual({
      perSide: [20, 2.5],
      remainderKg: 0,
      label: 'Per side: 20 + 2.5 kg',
    });
  });

  it('tracks unallocated remainder when target weight cannot be matched exactly', () => {
    expect(calculateBarbellPlates(61)).toEqual({
      perSide: [20],
      remainderKg: 1,
      label: 'Per side: 20 kg',
    });
  });
});

describe('suggestNextTarget', () => {
  it('returns starter target when lastSet is null', () => {
    expect(suggestNextTarget(null, 'standard')).toEqual({
      suggestedWeight: 20,
      suggestedReps: 8,
      hint: 'Starter target',
    });
  });

  it('adds +2.5 kg in surplus_overload mode', () => {
    expect(
      suggestNextTarget({ weight: 80, reps: 8 }, 'surplus_overload')
    ).toEqual({
      suggestedWeight: 82.5,
      suggestedReps: 8,
      hint: 'Surplus: +2.5 kg vs last',
    });
  });

  it('matches last set in moderate_deficit mode', () => {
    expect(
      suggestNextTarget({ weight: 80, reps: 8 }, 'moderate_deficit')
    ).toEqual({
      suggestedWeight: 80,
      suggestedReps: 8,
      hint: 'Deficit: match last set',
    });
  });

  it('adds +1 rep in standard mode', () => {
    expect(suggestNextTarget({ weight: 80, reps: 8 }, 'standard')).toEqual({
      suggestedWeight: 80,
      suggestedReps: 9,
      hint: 'Standard: +1 rep vs last',
    });
  });
});
