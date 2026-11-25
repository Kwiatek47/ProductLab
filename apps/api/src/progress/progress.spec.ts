import { calculateProgress, ProgressResult } from './progress';

const TASKS = { solvedTasks: 2, activeTasks: 6 };

function result(sessionId: string, overallScore: number, date: string, scores: [string, number][]): ProgressResult {
  return {
    sessionId,
    overallScore,
    createdAt: new Date(date),
    criteria: scores.map(([key, score]) => ({ key, name: `Name of ${key}`, score })),
  };
}

describe('calculateProgress (spec 008/R4)', () => {
  it('gives 3 sessions, average 65, change +8 and one score list per criterion in date order for 58, 71, 66 (008/A4)', () => {
    const results = [
      // Given out of order: the calculation orders by the result date.
      result('s2', 71, '2026-11-21T10:00:00Z', [['scaling', 4], ['components_responsibilities', 4]]),
      result('s1', 58, '2026-11-20T10:00:00Z', [['scaling', 3], ['components_responsibilities', 3]]),
      result('s3', 66, '2026-11-22T10:00:00Z', [['scaling', 3], ['components_responsibilities', 4]]),
    ];

    expect(calculateProgress(results, TASKS)).toEqual({
      sessions: 3,
      averageScore: 65,
      scoreChange: 8,
      solvedTasks: 2,
      activeTasks: 6,
      criteria: [
        {
          key: 'scaling',
          name: 'Name of scaling',
          scores: [
            { sessionId: 's1', date: '2026-11-20T10:00:00.000Z', score: 3 },
            { sessionId: 's2', date: '2026-11-21T10:00:00.000Z', score: 4 },
            { sessionId: 's3', date: '2026-11-22T10:00:00.000Z', score: 3 },
          ],
        },
        {
          key: 'components_responsibilities',
          name: 'Name of components_responsibilities',
          scores: [
            { sessionId: 's1', date: '2026-11-20T10:00:00.000Z', score: 3 },
            { sessionId: 's2', date: '2026-11-21T10:00:00.000Z', score: 4 },
            { sessionId: 's3', date: '2026-11-22T10:00:00.000Z', score: 4 },
          ],
        },
      ],
    });
  });

  it('gives null average and change, and no criteria, without a result', () => {
    expect(calculateProgress([], { solvedTasks: 0, activeTasks: 6 })).toEqual({
      sessions: 0,
      averageScore: null,
      scoreChange: null,
      solvedTasks: 0,
      activeTasks: 6,
      criteria: [],
    });
  });

  it('gives change 0 for one result', () => {
    expect(calculateProgress([result('s1', 50, '2026-11-20T10:00:00Z', [['scaling', 3]])], TASKS)).toMatchObject({
      sessions: 1,
      averageScore: 50,
      scoreChange: 0,
    });
  });

  it('gives a negative change when the last score is lower than the first', () => {
    const results = [result('s1', 75, '2026-11-20T10:00:00Z', []), result('s2', 50, '2026-11-21T10:00:00Z', [])];

    expect(calculateProgress(results, TASKS)).toMatchObject({ averageScore: 63, scoreChange: -25 });
  });

  it('lists a criterion only with the sessions that scored it, in order of its first result, with its newest name', () => {
    const results = [
      result('s1', 50, '2026-11-20T10:00:00Z', [['user_understanding', 3]]),
      {
        ...result('s2', 75, '2026-11-21T10:00:00Z', [['scaling', 4], ['user_understanding', 4]]),
        criteria: [
          { key: 'scaling', name: 'Skalowanie', score: 4 },
          { key: 'user_understanding', name: 'Zrozumienie użytkownika', score: 4 },
        ],
      },
    ];

    expect(calculateProgress(results, TASKS).criteria).toEqual([
      {
        key: 'user_understanding',
        name: 'Zrozumienie użytkownika',
        scores: [
          { sessionId: 's1', date: '2026-11-20T10:00:00.000Z', score: 3 },
          { sessionId: 's2', date: '2026-11-21T10:00:00.000Z', score: 4 },
        ],
      },
      { key: 'scaling', name: 'Skalowanie', scores: [{ sessionId: 's2', date: '2026-11-21T10:00:00.000Z', score: 4 }] },
    ]);
  });
});
