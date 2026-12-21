import { describe, expect, it } from 'vitest';
import { currentGoal, projectGoal, projectTimeline } from './goals';
import { activeLoan, buildPlan, buildState, EXAMPLE_LOAN, GOAL_IDS } from './test-fixtures';

describe('projectGoal', () => {
  it('home studio: R$ 7.500 com R$ 3.500/mês a partir de jan/2027 fica pronto em mar/2027', () => {
    expect(projectGoal({ target: 750_000, saved: 0 }, 350_000, 0, '2027-01')).toEqual({
      months: 3,
      month: '2027-03',
      finalBalance: 1_050_000,
    });
  });

  it('entrada do carro: com a sobra do studio e rendimento de 0,85% a.m., bate em mai/2028', () => {
    const projection = projectGoal({ target: 5_400_000, saved: 300_000 }, 350_000, 0.0085, '2027-04');
    expect(projection?.month).toBe('2028-05');
    expect(projection?.months).toBe(14);
  });

  it('sem rendimento, a mesma meta atrasa um mês', () => {
    const projection = projectGoal({ target: 5_400_000, saved: 300_000 }, 350_000, 0, '2027-04');
    expect(projection?.month).toBe('2028-06');
  });

  it('meta já batida: 0 meses', () => {
    expect(projectGoal({ target: 100_000, saved: 100_000 }, 0, 0, '2027-04')?.months).toBe(0);
  });

  it('sem aporte nem rendimento, nunca chega', () => {
    expect(projectGoal({ target: 100_000, saved: 0 }, 0, 0, '2027-01')).toBeNull();
  });
});

describe('currentGoal', () => {
  it('é a primeira meta não concluída', () => {
    const plan = buildPlan();
    expect(currentGoal(plan, buildState())?.id).toBe(GOAL_IDS.studio);
    expect(currentGoal(plan, buildState({ goalBalances: { [GOAL_IDS.studio]: 750_000 } }))?.id).toBe(
      GOAL_IDS.carDownPayment,
    );
  });

  it('quitação concluída quando o financiamento é pago', () => {
    const plan = buildPlan();
    const state = buildState({
      goalBalances: { [GOAL_IDS.studio]: 750_000, [GOAL_IDS.carDownPayment]: 5_400_000 },
      loan: activeLoan({ status: 'paid', balance: 0 }),
    });
    expect(currentGoal(plan, state)).toBeNull();
  });
});

describe('projectTimeline', () => {
  const plannedLoan = { ...EXAMPLE_LOAN };

  it('studio → entrada do carro → quitação, com a meta atual destacada', () => {
    const timeline = projectTimeline({
      plan: buildPlan(),
      state: buildState(),
      monthlyGoalContribution: 350_000,
      monthlyRate: 0.0085,
      fromMonth: '2027-01',
      plannedLoan,
    });

    expect(timeline.map((entry) => [entry.goalId, entry.status, entry.projectedMonth])).toEqual([
      [GOAL_IDS.studio, 'current', '2027-03'],
      [GOAL_IDS.carDownPayment, 'upcoming', '2028-05'],
      [GOAL_IDS.carPayoff, 'upcoming', expect.stringMatching(/^20(29|30)-\d{2}$/)],
    ]);
  });

  it('metas concluídas aparecem como feitas', () => {
    const timeline = projectTimeline({
      plan: buildPlan(),
      state: buildState({ goalBalances: { [GOAL_IDS.studio]: 750_000 } }),
      monthlyGoalContribution: 350_000,
      monthlyRate: 0.0085,
      fromMonth: '2027-04',
      plannedLoan,
    });
    expect(timeline.map((entry) => entry.status)).toEqual(['done', 'current', 'upcoming']);
    expect(timeline[0]?.projectedMonth).toBeNull();
  });

  it('sem aporte para metas, não inventa datas', () => {
    const timeline = projectTimeline({
      plan: buildPlan(),
      state: buildState(),
      monthlyGoalContribution: 0,
      monthlyRate: 0,
      fromMonth: '2027-01',
      plannedLoan,
    });
    expect(timeline.every((entry) => entry.projectedMonth === null)).toBe(true);
  });
});
