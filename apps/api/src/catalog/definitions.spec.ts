import { findMode, MODES } from './definitions';

describe('mode and phase definitions (spec 002/R1)', () => {
  const phases = [...new Map(MODES.flatMap((mode) => mode.phases).map((phase) => [phase.key, phase])).values()];

  it('defines Product Decomposition as product sense, UI and system design, in this order', () => {
    expect(findMode('PRODUCT_DECOMPOSITION')?.phases.map((phase) => phase.key)).toEqual([
      'product_sense',
      'ui',
      'system_design',
    ]);
    expect(findMode('PRODUCT_SENSE')?.phases.map((phase) => phase.key)).toEqual(['product_sense']);
    expect(findMode('SYSTEM_DESIGN')?.phases.map((phase) => phase.key)).toEqual(['system_design']);
  });

  it('gives each phase the criteria and the palette of product.md', () => {
    const byKey = Object.fromEntries(
      phases.map((phase) => [
        phase.key,
        { criteria: phase.criteria.map((criterion) => criterion.key), palette: phase.palette.map((item) => item.type) },
      ]),
    );
    expect(byKey).toEqual({
      product_sense: {
        criteria: ['user_understanding', 'problem_definition', 'success_metrics'],
        palette: ['user', 'problem', 'goal', 'metric', 'feature'],
      },
      ui: { criteria: ['flow_completeness', 'interface_simplicity'], palette: ['screen'] },
      system_design: {
        criteria: ['components_responsibilities', 'scaling', 'requirement_reaction'],
        palette: ['client', 'service', 'db', 'cache', 'queue'],
      },
    });
  });

  it('keeps criterion keys and element types unique across phases', () => {
    const criteria = phases.flatMap((phase) => phase.criteria.map((criterion) => criterion.key));
    const types = phases.flatMap((phase) => phase.palette.map((item) => item.type));
    expect(new Set(criteria).size).toBe(criteria.length);
    expect(new Set(types).size).toBe(types.length);
  });

  it('gives every phase 15 minutes', () => {
    expect(phases.map((phase) => phase.timeLimitSeconds)).toEqual([900, 900, 900]);
  });
});
