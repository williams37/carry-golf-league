// Batch 2: whole-dollar no-tie skins, pot of gold, play without handicaps, gross default, scorecard par/index/yardage.
import { describe, it, expect } from 'vitest';
import {
  weekSkins, skinsPayout, potOfGold, goldWeek, seasonSkins, weekEntrants, teamResults, standings, computeHandicaps,
  settingsOf, skinsMode, GROSS_SKINS_SINCE,
} from '../src/lib/golf.js';
import { blankLeague } from '../src/lib/seed.js';
import { cardNine, nineYards, libraryYards, indexLibrary, teeSetsFromCard, refreshFromCard, defaultPars } from '../src/lib/courseLibrary.js';
import { rankIndexes } from '../src/views/CoursePicker.jsx';
import { checkPars, checkIndex, checkYards } from '../scripts/lib/tee-ocr.mjs';

const pars = [4, 4, 3, 5, 4, 4, 3, 5, 4];
const course = () => ({ id: 'c1', name: 'Maple Run', rating: 36, slope: 113, par: 36, holes: pars.map((par, i) => ({ par, si: i + 1 })) });
const NAMES = ['Avery Stone', 'Blake Rowan', 'Casey Lark', 'Drew Finch', 'Emery Vale', 'Frankie Moss', 'Gray Hollis', 'Harper Quill'];
const card = (over) => pars.map((p, i) => p + (Array.isArray(over) ? over[i] : over));
function league({ n = 4, settings = { skins: { mode: 'gross', buyIn: 5 } }, weeks = [], createdAt = Date.now() } = {}) {
  return { id: 't', name: 'Test', createdAt, settings, players: NAMES.slice(0, n).map((name, i) => ({ id: 'p' + i, name, startIndex: 0 })), courses: [course()], weeks };
}
/** overs: per player, a number (strokes over par every hole), an array, or null for no card. */
const week = (num, overs, extra = {}) => {
  const scores = {};
  overs.forEach((o, i) => { if (o != null) scores['p' + i] = { holes: card(o), status: 'approved' }; });
  return { id: 'w' + num, number: num, date: '2026-11-' + String(num).padStart(2, '0'), courseId: 'c1', teams: [], subs: {}, scores, final: true, ...extra };
};
const Z = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const win = (holes) => Z.map((_, i) => (holes.includes(i + 1) ? -1 : 0)); // birdie on these holes, par elsewhere

describe('skins: no ties, whole dollars', () => {
  it('only 4 of 9 holes won → each skin is a quarter of the pot, rounded down; the change goes to the pot of gold', () => {
    // 7 players × $5 = $35. Holes 1, 3, 5, 7 are won outright; the rest tie.
    const overs = [win([1]), win([3]), win([5]), win([7]), Z, Z, Z];
    const lg = league({ n: 7, weeks: [week(1, overs)] });
    const s = weekSkins(lg, lg.weeks[0]);
    expect(s.pot).toBe(35);
    expect(s.awardedUnits).toBe(4);
    expect(s.perSkin).toBe(8); // 35 / 4 = 8.75 → $8
    expect(s.toGold).toBe(3); // 35 − 4 × 8
    expect(s.holes.filter((h) => !h.winner).every((h) => h.units === 0 && h.tied.length > 1)).toBe(true);
    const pay = skinsPayout(lg, lg.weeks[0], s);
    expect(pay.rows.find((r) => r.key === 'p0')).toMatchObject({ owed: 8, net: 3, holes: [1] });
    expect(pay.rows.every((r) => Number.isInteger(r.owed))).toBe(true);
    expect(pay.rows.reduce((a, r) => a + r.owed, 0) + pay.toGold).toBe(35); // every dollar is accounted for
  });
  it('a tie pays nobody and nothing carries to the next hole', () => {
    const lg = league({ weeks: [week(1, [win([1, 2]), win([1]), Z, win([3])])] });
    const s = weekSkins(lg, lg.weeks[0]);
    expect(s.holes[0].winner).toBe(null); // p0 and p1 tie on 1
    expect(s.holes[1]).toMatchObject({ winner: 'p0', units: 1 }); // hole 2 is worth one skin, not two
    expect(s.holes[2]).toMatchObject({ winner: 'p3', units: 1 });
    expect(s.perSkin).toBe(10); // $20 over 2 won holes
  });
  it('every hole tied → nobody is paid and the whole week goes into the pot of gold', () => {
    const lg = league({ weeks: [week(1, [Z, Z, Z, Z])] });
    const s = weekSkins(lg, lg.weeks[0]);
    expect(s.awardedUnits).toBe(0);
    expect(s.toGold).toBe(20);
    const pay = skinsPayout(lg, lg.weeks[0], s);
    expect(pay.noWinner).toBe(true);
    expect(pay.rows.every((r) => r.owed === 0)).toBe(true);
    expect(potOfGold(lg).total).toBe(20);
  });
  it('players who did not pay in cannot win, cannot tie someone out, and add nothing to the pot', () => {
    // p1 birdies hole 1 too, but isn't in the skins: p0 still wins hole 1 outright.
    const lg = league({ weeks: [week(1, [win([1]), win([1, 2]), Z, Z], { skinsIn: { p0: true, p2: true, p3: true } })] });
    const s = weekSkins(lg, lg.weeks[0]);
    expect(s.pot).toBe(15);
    expect(s.holes[0].winner).toBe('p0');
    expect(s.holes[1].winner).toBe(null); // p1's birdie on 2 doesn't count
    expect(Object.keys(s.byKey)).toEqual(['p0']);
    expect(s.perSkin).toBe(15);
  });
  it('subs who pay in play for skins; an out regular with no card is not in the pot', () => {
    const w = week(1, [null, Z, Z, null], { out: { p3: true }, subs: { p0: { name: 'Jordan Pike' } }, skinsIn: { 'sub:p0': true, p1: true, p2: true, p3: true } });
    w.scores['sub:p0'] = { holes: card(win([4])), status: 'approved' };
    const lg = league({ weeks: [w] });
    const s = weekSkins(lg, w);
    expect(s.field.map((e) => e.key).sort()).toEqual(['p1', 'p2', 'sub:p0']);
    expect(s.pot).toBe(15);
    expect(s.byKey['sub:p0']).toEqual({ units: 1, money: 15 });
  });
  it('season money is whole dollars', () => {
    const lg = league({ n: 7, weeks: [week(1, [win([1]), win([3]), win([5]), Z, Z, Z, Z])] }); // 35 / 3 = 11.67
    const t = seasonSkins(lg);
    expect(t.map((x) => x.money)).toEqual([11, 11, 11]);
  });
});

describe('pot of gold', () => {
  const season = (gold) => league({
    settings: { skins: { mode: 'gross', buyIn: 5, potOfGold: gold } },
    weeks: [
      week(1, [win([1]), win([2]), win([3]), Z]), // $20 / 3 = $6 each, $2 change
      week(2, [Z, Z, Z, Z]), // all tied: $20 to the pot
      week(3, [win([1]), Z, Z, Z]), // $20 to one skin, no change
      week(4, [win([1]), win([2]), win([3]), Z]), // payout week when picked
    ],
  });
  it('grows from change and unwon weeks all season', () => {
    const p = potOfGold(season({ on: false }));
    expect(p.weeks.map((w) => w.added)).toEqual([2, 20, 0, 2]);
    expect(p.total).toBe(24);
    expect(p.payoutWeek).toBe(null);
  });
  it('the whole pot pays out in the chosen final week, split over that week\'s won skins', () => {
    const lg = season({ on: true, date: '2026-11-04' });
    expect(goldWeek(lg).number).toBe(4);
    const s = weekSkins(lg, lg.weeks[3]);
    expect(s.isGold).toBe(true);
    expect(s.bonus).toBe(22); // 2 + 20 + 0 built up before week 4
    expect(s.total).toBe(42);
    expect(s.perSkin).toBe(14); // 42 / 3
    expect(s.toGold).toBe(0);
    const p = potOfGold(lg);
    expect(p.paidOut).toBe(22);
    expect(p.total).toBe(0); // starts again from the payout's change
  });
  it('the date picks the first week on or after it; nothing before then is touched', () => {
    const lg = season({ on: true, date: '2026-11-03' });
    expect(goldWeek(lg).number).toBe(3);
    expect(weekSkins(lg, lg.weeks[0]).bonus).toBe(0);
    const s3 = weekSkins(lg, lg.weeks[2]);
    expect(s3.bonus).toBe(22);
    expect(s3.byKey.p0.money).toBe(42); // one skin takes the week's $20 and the $22 pot
  });
  it('if nobody wins a skin in the payout week the pot keeps growing', () => {
    const lg = season({ on: true, date: '2026-11-02' });
    const p = potOfGold(lg);
    expect(p.paidOut).toBe(0);
    expect(p.total).toBe(24);
  });
  it('turned off, the date is ignored', () => {
    expect(goldWeek(season({ on: false, date: '2026-11-04' }))).toBe(null);
  });
  it('a live week does not feed the pot yet', () => {
    const lg = season({ on: false });
    lg.weeks[1].final = false; lg.weeks[1].scores.p3 = { holes: [4, 4, null, null, null, null, null, null, null], status: 'approved' };
    expect(potOfGold(lg).total).toBe(4);
  });
});

describe('play without handicaps', () => {
  const mk = (noHandicaps) => {
    const lg = league({ settings: { noHandicaps, skins: { mode: 'net', buyIn: 5 } }, weeks: [week(1, [2, 0, 1, 1], { teams: [['p0', 'p1'], ['p2', 'p3']] })] });
    lg.players[0].startIndex = 20; // gets 20 strokes with handicaps on
    return lg;
  };
  it('standings, team results and skins all go gross', () => {
    const on = mk(false), off = mk(true);
    const eOn = weekEntrants(on, on.weeks[0]).find((e) => e.key === 'p0');
    const eOff = weekEntrants(off, off.weeks[0]).find((e) => e.key === 'p0');
    expect(eOn.net).toBe(54 - 20);
    expect(eOff.net).toBe(54); // net = gross
    expect(standings(off)[0].id).toBe('p1');
    expect(standings(on)[0].id).toBe('p0');
    expect(teamResults(off, off.weeks[0]).find((t) => t.team === 0).net).toBe(54 + 36);
    expect(skinsMode(off)).toBe('gross');
    expect(weekSkins(off, off.weeks[0]).holes.every((h) => h.scores.every((s) => s.dot === 0))).toBe(true);
  });
  it('handicaps keep tracking underneath, so turning them back on loses nothing', () => {
    const on = mk(false), off = mk(true);
    expect(computeHandicaps(off).log).toEqual(computeHandicaps(on).log);
    expect(weekEntrants(off, off.weeks[0]).find((e) => e.key === 'p0').index).toBe(20);
    off.settings.noHandicaps = false;
    expect(standings(off)).toEqual(standings(on));
  });
});

describe('skins default to gross for new leagues', () => {
  it('a new league is gross; the commissioner can still choose net', () => {
    const lg = blankLeague('New League', ['Avery Stone', 'Blake Rowan']);
    expect(settingsOf(lg).skins.mode).toBe('gross');
    lg.settings.skins.mode = 'net';
    expect(settingsOf(lg).skins.mode).toBe('net');
  });
  it('an existing league that never saved a mode keeps playing net', () => {
    expect(settingsOf({ createdAt: GROSS_SKINS_SINCE - 864e5, settings: {} }).skins.mode).toBe('net');
    expect(settingsOf({ settings: {} }).skins.mode).toBe('net');
    expect(settingsOf({ createdAt: GROSS_SKINS_SINCE - 864e5, settings: { skins: { mode: 'gross' } } }).skins.mode).toBe('gross');
    expect(settingsOf({ createdAt: GROSS_SKINS_SINCE + 1, settings: {} }).skins.mode).toBe('gross');
  });
});

describe('scorecard OCR: par, index and yardage for the chosen nine', () => {
  // The card the commissioner reported: back nine is 4,5,4,3,4,4,5,3,4 (the old placeholder showed 4,4,3,5,4,4,3,5,4).
  const P18 = [4, 4, 3, 4, 4, 5, 4, 3, 5, 4, 5, 4, 3, 4, 4, 5, 3, 4];
  const I18 = [5, 15, 13, 3, 11, 9, 1, 17, 7, 16, 14, 2, 6, 8, 12, 18, 4, 10];
  const lib = indexLibrary(
    { cols: ['id', 'name', 'loc', 'par', 'diff', 'plays', 'updated', 'designer'], courses: [[42, 'Cedar Hollow', 'Ohio, USA', 72, 5, 10, '2026-01-01', 'X'], [43, 'Short Pines', 'Ohio, USA', 35, 4, 3, '', 'Y']] },
    { cards: { 42: { t: [['Blue', 72.4, 131, 3410, 3388], ['White', 70.1, 125]], p: P18, i: I18 }, 43: { t: [['Blue', 35.1, 115, 3029]], p: [4, 4, 3, 5, 3, 4, 3, 5, 4], i: [7, 1, 9, 2, 6, 4, 8, 3, 5] } } },
  );
  const c18 = lib.courses[0], c9 = lib.courses[1];
  it('the back nine maps to card holes 10–18, the front to 1–9', () => {
    expect(cardNine(c18, 'back').pars).toEqual([4, 5, 4, 3, 4, 4, 5, 3, 4]);
    expect(cardNine(c18, 'front').pars).toEqual([4, 4, 3, 4, 4, 5, 4, 3, 5]);
    expect(cardNine(c18, 'back').index).toEqual([16, 14, 2, 6, 8, 12, 18, 4, 10]);
    expect(rankIndexes(cardNine(c18, 'back').index)).toEqual([8, 7, 1, 3, 4, 6, 9, 2, 5]);
    expect(rankIndexes(cardNine(c18, 'front').index)).toEqual([3, 8, 7, 2, 6, 5, 1, 9, 4]);
  });
  it('a 9-hole card is its own nine; a course without card data gets nulls (the picker falls back)', () => {
    expect(cardNine(c9, 'back').pars).toEqual([4, 4, 3, 5, 3, 4, 3, 5, 4]);
    expect(cardNine({}, 'front')).toEqual({ pars: null, index: null });
  });
  it('tee yardage follows the nine; a tee without yardage shows just its name', () => {
    const blue = c18.cardTees.find((t) => t.name === 'Blue');
    expect(nineYards(blue, 'front')).toBe(3410);
    expect(nineYards(blue, 'back')).toBe(3388);
    expect(nineYards(c18.cardTees.find((t) => t.name === 'White'), 'back')).toBe(null);
    const sets = teeSetsFromCard(c18.cardTees, { par9: 36, par18: 72, nine: 'back' });
    expect(sets.find((t) => t.name === 'Blue').yards).toBe(3388);
    expect(sets.find((t) => t.name === 'White').yards).toBeUndefined();
    expect(teeSetsFromCard(c9.cardTees, { nine9: true, par9: 35, par18: 70 })[0].yards).toBe(3029);
    expect(libraryYards(lib, { lib: { id: 42, nine: 'back' } })).toEqual({ Blue: 3388 });
  });
  it('a course saved with the old placeholder pars can be re-read from its card', () => {
    const saved = { id: 'cx', name: 'Cedar Hollow — Back Nine', par: 36, lib: { id: 42, nine: 'back' },
      holes: defaultPars(36).map((par, i) => ({ par, si: [1, 5, 9, 3, 7, 2, 8, 4, 6][i] })), teeSets: [{ name: 'Blue', rating: 36.2, slope: 131 }] };
    expect(saved.holes.map((h) => h.par)).toEqual([4, 4, 3, 5, 4, 4, 3, 5, 4]); // what the commissioner saw
    const { course, changed } = refreshFromCard(lib, saved);
    expect(changed).toEqual(['par', 'index', 'yardage']);
    expect(course.holes.map((h) => h.par)).toEqual([4, 5, 4, 3, 4, 4, 5, 3, 4]);
    expect(course.holes.map((h) => h.si)).toEqual([8, 7, 1, 3, 4, 6, 9, 2, 5]);
    expect(course.teeSets[0]).toMatchObject({ name: 'Blue', rating: 36.2, slope: 131, yards: 3388 });
    expect(refreshFromCard(lib, course).changed).toEqual([]);
    expect(refreshFromCard(lib, { ...saved, lib: undefined }).changed).toEqual([]);
  });
  it('OCR rows only count when their checksums hold', () => {
    expect(checkPars([...P18, 72], 18)).toEqual(P18);
    expect(checkPars([...P18, 71], 18)).toBe(null); // doesn't add up to the printed total
    expect(checkPars([4, 4, 8, 5, 3, 4, 3, 5, 4, 40], 9)).toBe(null); // 8 isn't a par
    expect(checkIndex(I18, 18)).toEqual(I18);
    expect(checkIndex([...I18.slice(0, 17), 5], 18)).toBe(null); // duplicate
    expect(checkIndex([1, 3, 5, 7, 9, 11, 13, 15, 17], 9)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17]);
    expect(checkYards([385, 450, 187, 503, 162, 314, 138, 509, 381, 3029], 9)).toHaveLength(9);
    expect(checkYards([385, 450, 187, 503, 162, 314, 138, 509, 387, 3029], 9)).toBe(null);
  });
});
