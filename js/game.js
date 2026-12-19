// Game rules and state (no screen code here).
import { uid } from './util.js?v=202612191725';

export const COLORS = [
  { key: 'orange', name: 'برتقالي', hex: '#ff8a1f' },
  { key: 'blue', name: 'أزرق', hex: '#2f8cff' },
  { key: 'purple', name: 'بنفسجي', hex: '#a45cff' },
  { key: 'green', name: 'أخضر', hex: '#2fd27a' },
  { key: 'red', name: 'أحمر', hex: '#ff4d5e' },
  { key: 'yellow', name: 'أصفر', hex: '#ffd23f' },
  { key: 'pink', name: 'وردي', hex: '#ff5fb8' },
  { key: 'teal', name: 'فيروزي', hex: '#22c7d6' },
];
export const MIN_COMPS = 2, MAX_COMPS = 8;
// grid columns for a row of n competitors: one row up to 4, then two rows
export const colsFor = n => n <= 4 ? n : Math.ceil(n / 2);

export const MODES = {
  classic: { name: 'اللعبة الأصلية', short: 'الأصلية', desc: 'كل متسابق يختار نادياً، ثم كل واحد يذكر لاعباً لعب لأكبر عدد من الأندية الثلاثة.', round: 'clubs3' },
  discovery: { name: 'اكتشاف اللاعب', short: 'اكتشاف اللاعب', desc: 'يظهر لاعب، وكل متسابق يذكر نادياً لعب له.', round: 'player' },
  club: { name: 'تاريخ النادي', short: 'تاريخ النادي', desc: 'يظهر نادٍ، وكل متسابق يذكر لاعباً لعب له.', round: 'club' },
  legends: { name: 'أساطير الكرة', short: 'الأساطير', desc: 'مثل اكتشاف اللاعب لكن مع لاعبين معتزلين وأساطير.', round: 'player' },
  mixed: { name: 'تحدي منوّع', short: 'منوّع', desc: 'جولات مختلطة: لاعب حالي، أسطورة، أو نادٍ.', round: 'mixed' },
  auction: { name: 'انزل لي 🥊 (مزايدة)', short: 'انزل لي', desc: 'ناديين: زايد كم لاعب تقدر تذكر أو قل «انزل لي». أعلى مزايد لازم يجيبهم.', round: 'auction' },
  manual: { name: 'التحدي اليدوي', short: 'يدوي', desc: 'المقدم يبحث عن لاعب بنفسه ويضعه في الجولة، والمتسابقون يذكرون أنديته.', round: 'player' },
};

export const DEFAULT_SCORING = { perClub: 1, trebleBonus: 0, perCorrect: 1, wrongPenalty: 0 };

export function newGame({ names, avatars, mode = 'classic', rounds = 10, scoring = {}, randomClubs = false }) {
  return {
    id: uid('g'), mode, randomClubs: !!randomClubs, totalRounds: rounds, round: 1, status: 'playing', paused: false,
    scoring: { ...DEFAULT_SCORING, ...scoring },
    competitors: names.map((n, i) => ({ id: i, name: n || `متسابق ${i + 1}`, color: COLORS[i].hex, colorKey: COLORS[i].key, avatar: avatars?.[i] || '', adjust: 0 })),
    rounds: [], usedPlayers: [], queue: [], startedAt: new Date().toISOString(), finishedAt: null,
  };
}

const rot = (r, n) => Array.from({ length: n }, (_, i) => (r - 1 + i) % n);

export function roundType(g, r) {
  const t = MODES[g.mode].round;
  if (t !== 'mixed') return t;
  return ['player', 'club', 'legend'][(r - 1) % 3];
}

export function makeRound(g, r = g.round) {
  const type = roundType(g, r);
  const order = rot(r, g.competitors.length);
  if (type === 'auction') return { n: r, type, order, clubs: [], phase: 'clubs', active: [...order], turn: 0, bid: 0, bidder: null, named: [], answers: order.map(c => ({ comp: c, result: null, revealed: false, pts: 0 })) };
  if (type === 'clubs3') return { n: r, type, order, clubs: [0, 1, 2].map(i => ({ slot: i + 1, by: order[i % order.length], club: null })), answers: order.map(c => ({ comp: c, player: null, checks: [], revealed: false, points: 0 })) };
  if (type === 'club') return { n: r, type, order, club: null, answers: order.map(c => ({ comp: c, player: null, result: null, revealed: false, points: 0 })) };
  return { n: r, type: 'player', legend: type === 'legend', order, player: null, answers: order.map(c => ({ comp: c, club: null, result: null, revealed: false, points: 0 })) };
}

export function current(g) {
  let r = g.rounds.find(x => x.n === g.round);
  if (!r) { r = makeRound(g); g.rounds.push(r); }
  return r;
}

export function points(g, r, a) {
  const s = g.scoring;
  if (r.type === 'auction') return a.pts || 0;
  if (r.type === 'clubs3') {
    const yes = a.checks.filter(c => c.result === 'yes').length;
    return yes * s.perClub + (yes === 3 ? s.trebleBonus : 0);
  }
  if (a.result === 'yes') return s.perCorrect;
  if (a.result === 'no') return -s.wrongPenalty;
  return 0;
}

export function isRoundComplete(r) {
  if (r.type === 'auction') return r.phase === 'done';
  return r.answers.every(a => a.revealed && (r.type === 'clubs3' ? a.checks.every(c => c.result !== 'uncertain') : a.result !== 'uncertain'));
}

// recompute totals from all revealed answers + manual adjustments
export function totals(g) {
  const t = g.competitors.map(c => ({ score: c.adjust || 0, correct: 0, wrong: 0, trebles: 0, answered: 0 }));
  for (const r of g.rounds) for (const a of r.answers) {
    if (!a.revealed) continue;
    const x = t[a.comp];
    a.points = points(g, r, a);
    x.score += a.points; x.answered++;
    if (r.type === 'clubs3') {
      a.checks.forEach(c => { if (c.result === 'yes') x.correct++; else if (c.result === 'no') x.wrong++; });
      if (a.checks.length === 3 && a.checks.every(c => c.result === 'yes')) x.trebles++;
    } else if (a.result === 'yes') x.correct++; else if (a.result === 'no') x.wrong++;
  }
  return t;
}

export function ranking(g) {
  const t = totals(g);
  const tw = g.tiebreak?.winner ?? -1;   // the tie-break winner goes above the others on the same score
  const order = t.map((x, i) => ({ i, ...x })).sort((a, b) => b.score - a.score || (b.i === tw) - (a.i === tw));
  let rank = 0;
  order.forEach((o, k) => { const p = order[k - 1]; if (!p || o.score !== p.score || p.i === tw) rank = k + 1; o.rank = rank; });
  return order;
}

export function roundGains(g, r) {
  return r.answers.filter(a => a.revealed).map(a => ({ comp: a.comp, pts: points(g, r, a) }));
}

export function roundOutcome(g, r) {
  if (!isRoundComplete(r)) return null;
  const gains = r.answers.map(a => ({ comp: a.comp, pts: points(g, r, a) }));
  const max = Math.max(...gains.map(x => x.pts));
  if (max <= 0) return { kind: 'none' };
  const top = gains.filter(x => x.pts === max).map(x => x.comp);
  return top.length > 1 ? { kind: 'tie', comps: top } : { kind: 'win', comps: top };
}

export function finalOutcome(g) {
  const rk = ranking(g);
  const top = rk.filter(x => x.rank === 1);
  return { ranking: rk, tie: top.length > 1, winners: top.map(x => x.i), tiebreakWon: g.tiebreak?.winner != null };
}

export function usedPlayerIds(g) {
  const s = new Set(g.usedPlayers || []);
  for (const r of g.rounds) {
    if (r.player) s.add(r.player.id);
    for (const a of r.answers) if (a.player) s.add(a.player.id);
    for (const x of r.named || []) if (x.player) s.add(x.player.id);
  }
  return s;
}

export function summary(g) {
  const f = finalOutcome(g);
  return {
    id: g.id, mode: g.mode, rounds: g.rounds.filter(r => r.answers.some(a => a.revealed)).length,
    startedAt: g.startedAt, finishedAt: g.finishedAt,
    players: g.competitors.map((c, i) => ({ name: c.name, color: c.color, ...totals(g)[i] })),
    winners: f.winners.map(i => g.competitors[i].name), tie: f.tie,
  };
}
