import { coveredExpectedTopics, uncoveredTopics } from './covered-topics';

const expected = ['generating short codes', 'database for the mapping', 'read-heavy traffic and cache'];

describe('coveredExpectedTopics', () => {
  it('keeps only expected topics, matched without regard to letter case and spaces, in the task order', () => {
    expect(
      coveredExpectedTopics(expected, [' Database for the mapping', 'something else', 'generating short codes']),
    ).toEqual(['generating short codes', 'database for the mapping']);
  });
});

describe('uncoveredTopics', () => {
  it('lists the expected topics that are not covered, in the task order', () => {
    expect(uncoveredTopics(expected, ['database for the mapping'])).toEqual([
      'generating short codes',
      'read-heavy traffic and cache',
    ]);
  });
});
