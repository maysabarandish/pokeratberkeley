import { buildPots, assertPotsBalanced, ContributorInfo } from './pots';


function mkC(seatIndex: number, totalInvested: number, folded = false): ContributorInfo {
  return { seatIndex, totalInvested, folded };
}

describe('buildPots', () => {
  test('single winner, no side pots', () => {
    const cs = [mkC(0, 100), mkC(1, 100), mkC(2, 100)];
    const pots = buildPots(cs);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(300);
    expect(pots[0].eligibleSeatIndices).toEqual([0, 1, 2]);
    assertPotsBalanced(pots, cs);
  });

  test('one all-in creates a side pot', () => {
    // A all-in at 50, B and C have 100
    const cs = [mkC(0, 50), mkC(1, 100), mkC(2, 100)];
    const pots = buildPots(cs);
    // Main: 50*3=150 eligible [0,1,2]; Side: 50*2=100 eligible [1,2]
    assertPotsBalanced(pots, cs);
    expect(pots[0].amount).toBe(150);
    expect(pots[0].eligibleSeatIndices).toEqual([0, 1, 2]);
    expect(pots[1].amount).toBe(100);
    expect(pots[1].eligibleSeatIndices).toEqual([1, 2]);
  });

  test('two all-ins at different depths', () => {
    const cs = [mkC(0, 50), mkC(1, 100), mkC(2, 200)];
    const pots = buildPots(cs);
    assertPotsBalanced(pots, cs);
    // Pot1: 50*3=150 [0,1,2]; Pot2: 50*2=100 [1,2]; Pot3: 100*1=100 [2]
    expect(pots[0]).toEqual({ amount: 150, eligibleSeatIndices: [0, 1, 2] });
    expect(pots[1]).toEqual({ amount: 100, eligibleSeatIndices: [1, 2] });
    expect(pots[2]).toEqual({ amount: 100, eligibleSeatIndices: [2] });
  });

  test('folded player chips go to pot but not eligible', () => {
    const cs = [mkC(0, 50), mkC(1, 100), mkC(2, 200), mkC(3, 75, true)];
    const pots = buildPots(cs);
    assertPotsBalanced(pots, cs);
    // All-in levels: 50, 75, 100, 200
    // Pot1 (0..50): A=50,B=50,C=50,D=50 → 200, eligible [0,1,2] (D folded)
    expect(pots[0].eligibleSeatIndices).not.toContain(3);
    const total = pots.reduce((s, p) => s + p.amount, 0);
    expect(total).toBe(425);
  });

  test('split pot: tie between two players', () => {
    const cs = [mkC(0, 100), mkC(1, 100)];
    const pots = buildPots(cs);
    assertPotsBalanced(pots, cs);
    expect(pots[0].amount).toBe(200);
    expect(pots[0].eligibleSeatIndices).toEqual([0, 1]);
  });

  test('three-way all-in at different stacks', () => {
    const cs = [mkC(0, 30), mkC(1, 60), mkC(2, 90)];
    const pots = buildPots(cs);
    assertPotsBalanced(pots, cs);
    expect(pots[0]).toEqual({ amount: 90, eligibleSeatIndices: [0, 1, 2] });
    expect(pots[1]).toEqual({ amount: 60, eligibleSeatIndices: [1, 2] });
    expect(pots[2]).toEqual({ amount: 30, eligibleSeatIndices: [2] });
  });

  test('folded player before all-in', () => {
    // D folded at 30, A all-in at 50, B and C have more
    const cs = [mkC(0, 50), mkC(1, 100), mkC(2, 200), mkC(3, 30, true)];
    const pots = buildPots(cs);
    assertPotsBalanced(pots, cs);
    // D's 30 goes into the main pot but D is not eligible
    expect(pots[0].eligibleSeatIndices).not.toContain(3);
  });
});
