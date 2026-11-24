import { FakeClock } from '../common/fake-clock';
import { OwnTurnTriggers } from './own-turn-triggers';

describe('OwnTurnTriggers', () => {
  let clock: FakeClock;
  let start: number;
  let fired: { sessionId: string; trigger: string; at: number }[];
  let triggers: OwnTurnTriggers;

  beforeEach(() => {
    clock = new FakeClock();
    start = clock.now();
    fired = [];
    triggers = new OwnTurnTriggers(clock, clock, (sessionId, trigger) => {
      fired.push({ sessionId, trigger, at: clock.now() - start });
    });
  });

  it('fires a board change turn 10 seconds after the last change', () => {
    triggers.boardChanged('s1');
    clock.advance(5_000);
    triggers.boardChanged('s1');

    clock.advance(9_999);
    expect(fired).toEqual([]);

    clock.advance(1);
    expect(fired).toEqual([{ sessionId: 's1', trigger: 'board-change', at: 15_000 }]);
  });

  it('keeps two own-initiative turns at least 20 seconds apart', () => {
    triggers.boardChanged('s1');
    clock.advance(11_000);
    triggers.boardChanged('s1');

    clock.advance(18_999);
    expect(fired.map((turn) => turn.at)).toEqual([10_000]);

    clock.advance(1);
    expect(fired.map((turn) => turn.at)).toEqual([10_000, 30_000]);
  });

  it('handles sessions independently', () => {
    triggers.boardChanged('s1');
    clock.advance(10_000);
    triggers.boardChanged('s2');
    clock.advance(10_000);

    expect(fired.map((turn) => [turn.sessionId, turn.at])).toEqual([
      ['s1', 10_000],
      ['s2', 20_000],
    ]);
  });

  it('fires nothing for a session it forgot', () => {
    triggers.boardChanged('s1');

    triggers.forget('s1');
    clock.advance(60_000);

    expect(fired).toEqual([]);
  });
});
