// OLD MAID : ミニマムなババ抜き（ジジ抜き・推理勝ち抜けオプション付き）
import { pushEvent, aliveList } from '../../match.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'joker'];
export const RANK_LABEL = (r) => (r === 'joker' ? 'JOKER' : r);
export const CARD_DEFS = Object.fromEntries(RANKS.map((r) => [r, r === 'joker' ? { label: 'JOKER', dark: true } : { label: r }]));
export const rankOf = (id) => id.split('.')[0];

export const meta = {
  id: 'old-maid',
  name: 'OLD MAID',
  subtitle: '最後までカードを持っていた者が撃たれる',
  minPlayers: 2,
  maxPlayers: 6,
  options: [
    { key: 'jiji', label: 'ジジ抜き', type: 'bool', default: false,
      note: 'JOKERを2枚にした28枚から1枚を伏せて抜く（何が抜かれたかは誰にも分からない）' },
    { key: 'startMode', label: '開始時の手札', type: 'select', default: 'discard',
      choices: [{ value: 'discard', label: '捨てる' }, { value: 'pass', label: '渡す' }, { value: 'adjust', label: '調整' }],
      note: '捨てる：揃ったペアを捨てる ／ 渡す：ペアの片方を自分が引く相手（次の席）へ ／ 調整：同じ枚数・ペア無しで配る' },
    { key: 'shuffleBtn', label: 'SHUFFLEボタン', type: 'bool', default: false, showIf: (o) => !o.jiji,
      note: 'JOKERを持っている人が匿名で押せる（1ラウンド1回・残り3人以上）。サイコロの出目で全員の手札を回す' },
    { key: 'deduce', label: '推理勝ち抜け', type: 'bool', default: false, showIf: (o) => !!o.jiji,
      note: '好きな時に「ジジ」を指定。当たれば勝ち抜け（手札は配られる）／2回外すと即負け' },
  ],
  rulesHtml: `
    <p>A〜10・J・Q・K 各2枚＋JOKER1枚（計27枚）で遊ぶ、ミニマムなババ抜き。</p>
    <ul>
      <li>全員に配り、同じ数字のペアは自動で捨てる</li>
      <li>手番の人は、次の人の手札から1枚を選んで引く。ペアができたら捨てる</li>
      <li>手札が無くなった人は勝ち抜け。<b>最後までカードを持っていた人が敗者</b></li>
      <li>自分の手札は<b>ドラッグで並べ替え</b>、<b>クリックで少し上にずらす</b>ことができる（引く人にも見える）</li>
      <li>引く人がどのカードに手をかけているかは、全員に見える</li>
    </ul>
    <h3>ジジ抜き（オプション）</h3>
    <p>JOKERを2枚にした28枚から1枚を伏せたまま抜いて遊ぶ。抜かれたカードの相方が最後まで残る（JOKERが抜かれたら、もう1枚のJOKERが残る）。</p>
    <h3>推理勝ち抜け（ジジ抜き時のオプション）</h3>
    <p>手札が残っている人は好きなタイミングで「ジジは何か」を指定できる。当たれば勝ち抜けで、その人の手札は次の人から順に1枚ずつランダムに配られる。1回目の外れはセーフ、2回目の外れで即敗者。</p>`,
};

const isActive = (m, u) => m.alive[u] && (m.sub.hands[u] || []).length > 0;
export const activeList = (m) => m.seats.filter((u) => isActive(m, u));
function nextActive(m, uid) {
  const n = m.seats.length; let i = m.seats.indexOf(uid);
  for (let k = 0; k < n; k++) { i = (i + 1) % n; const u = m.seats[i]; if (u !== uid && isActive(m, u)) return u; }
  return null;
}

// 手札からペアを全部捨てる（捨てたランクの配列を返す）
function discardPairs(s, uid) {
  const h = s.hands[uid], out = [];
  const byRank = {};
  for (const id of h) (byRank[rankOf(id)] ||= []).push(id);
  for (const [r, ids] of Object.entries(byRank)) {
    for (let k = 0; k + 1 < ids.length; k += 2) {
      out.push(r);
      for (const id of [ids[k], ids[k + 1]]) h.splice(h.indexOf(id), 1);
    }
  }
  s.up[uid] = (s.up[uid] || []).filter((id) => h.includes(id));
  s.pairs.push(...out);
  return out;
}

export function startRound(m) {
  const al = aliveList(m), o = m.opts || {};
  const deck = [];
  for (const r of RANKS) {
    const n = r === 'joker' ? (o.jiji ? 2 : 1) : 2;
    for (let k = 1; k <= n; k++) deck.push(`${r}.${k}`);
  }
  shuffle(deck);
  const jiji = o.jiji ? deck.pop() : null;
  const hands = {}, up = {};
  for (const u of al) { hands[u] = []; up[u] = []; }
  let start = (m.prevLoser && m.seats.includes(m.prevLoser) && m.alive[m.prevLoser]) ? m.prevLoser : pick(al);
  // 配る（スタートの人から）
  const order = []; const si = m.seats.indexOf(start);
  for (let k = 0; k < m.seats.length; k++) { const u = m.seats[(si + k) % m.seats.length]; if (m.alive[u]) order.push(u); }
  const mode = o.startMode || 'discard';
  if (mode === 'adjust') { // 同じ枚数（差は最大1）かつペアなしで配る
    const groups = {};
    for (const c of deck) (groups[rankOf(c)] ||= []).push(c);
    const gl = shuffle(Object.values(groups)).sort((a, b) => b.length - a.length); // ペアから先に
    for (const g of gl) {
      const pool = shuffle(order.slice()).sort((a, b) => hands[a].length - hands[b].length);
      g.forEach((c, k) => hands[pool[k % pool.length]].push(c));
    }
  } else deck.forEach((c, i) => hands[order[i % order.length]].push(c));
  m.sub = { hands, up, pairs: [], jiji, miss: {}, out: [], turn: null, turnNo: 0, aim: null, shufUsed: {} };
  const s = m.sub;
  const dealt = Object.fromEntries(al.map((u) => [u, hands[u].length]));
  // hands0：配った直後の手札（自分の手札を1枚ずつ見せる演出用）
  pushEvent(m, { t: 'om_setup', players: order, dealt, jiji: !!jiji, start, mode, hands0: Object.fromEntries(al.map((u) => [u, hands[u].slice()])) });
  for (const u of al) shuffle(hands[u]);
  if (mode === 'pass') { // ペアの片方を、自分が引く相手（手番の逆方向＝次の席の人）へ渡す
    const nextOf = (u) => order[(order.indexOf(u) + 1) % order.length];
    const pairsOf = (u) => { const by = {}; for (const c of hands[u]) (by[rankOf(c)] ||= []).push(c); return Object.values(by).filter((x) => x.length >= 2); };
    const gives = [];
    let todo = order.flatMap((u) => pairsOf(u).map((ids) => ({ from: u, card: ids[0] }))); // まず全員同時
    for (let loop = 0; todo.length && loop < 50; loop++) {
      for (const g of todo) {
        const to = nextOf(g.from);
        hands[g.from].splice(hands[g.from].indexOf(g.card), 1);
        hands[to].splice(Math.floor(Math.random() * (hands[to].length + 1)), 0, g.card);
        gives.push({ from: g.from, to, card: g.card });
      }
      // 万一揃ったら、また1枚を次へ回す
      todo = order.flatMap((u) => pairsOf(u).map((ids) => ({ from: u, card: ids[0] })));
    }
    pushEvent(m, { t: 'om_pass', gives, left: Object.fromEntries(al.map((u) => [u, hands[u].length])) });
  }
  const discards = {};
  for (const u of al) discards[u] = discardPairs(s, u);
  pushEvent(m, { t: 'om_pairs0', discards, left: Object.fromEntries(al.map((u) => [u, hands[u].length])) });
  for (const u of al) if (!hands[u].length) { s.out.push(u); pushEvent(m, { t: 'om_out', uid: u, rank: s.out.length }); }
  if (checkEnd(m)) return;
  if (!isActive(m, start)) start = nextActive(m, start);
  beginTurn(m, start);
}

function beginTurn(m, uid) {
  const s = m.sub;
  s.turnNo += 1;
  s.turn = { uid, from: nextActive(m, uid), no: s.turnNo };
  s.aim = null;
  pushEvent(m, { t: 'om_turn', uid, from: s.turn.from });
}

function checkEnd(m) {
  const act = activeList(m);
  if (act.length <= 1) {
    const u = act[0];
    m.sub.turn = null;
    if (u) {
      const last = m.sub.hands[u].map(rankOf);
      m.loser = { uid: u, text: `最後まで残った（${last.map(RANK_LABEL).join('・')}）` };
      pushEvent(m, { t: 'om_last', uid: u, cards: m.sub.hands[u].slice(), jiji: m.sub.jiji });
    }
    return true;
  }
  return false;
}

export function currentActor(m) {
  const s = m.sub;
  if (m.phase !== 'round' || !s?.turn) return null;
  return s.turn.uid;
}

export function applyAction(m, uid, a) {
  const s = m.sub;
  if (!s) throw new Error('no round');
  if (a.type === 'arrange') { // 並べ替え・持ち上げ（いつでも）
    const h = s.hands[uid];
    if (!h || !m.alive[uid]) throw new Error('no hand');
    const order = a.order || [];
    if (order.length !== h.length || order.some((id) => !h.includes(id)) || new Set(order).size !== h.length) throw new Error('bad order');
    s.hands[uid] = order.slice();
    s.up[uid] = (a.up || []).filter((id) => h.includes(id)).slice(0, h.length);
    return;
  }
  if (a.type === 'aim') { // 引く人がどのカードに手をかけているか
    if (!s.turn || s.turn.uid !== uid) throw new Error('not your turn');
    s.aim = a.card && (s.hands[s.turn.from] || []).includes(a.card) ? { uid, card: a.card } : null;
    return;
  }
  if (a.type === 'guess') return guess(m, uid, a.rank);
  if (a.type === 'shuffle') return shuffleHands(m, uid);
  if (a.type === 'draw') {
    if (!s.turn || s.turn.uid !== uid) throw new Error('not your turn');
    const from = s.turn.from, fh = s.hands[from];
    const at = fh.indexOf(a.card);
    if (at < 0) throw new Error('bad card');
    const card = fh.splice(at, 1)[0];
    s.up[from] = (s.up[from] || []).filter((id) => id !== card);
    const h = s.hands[uid];
    const mate = h.find((id) => rankOf(id) === rankOf(card));
    let pair = null;
    if (mate) { h.splice(h.indexOf(mate), 1); s.up[uid] = (s.up[uid] || []).filter((id) => id !== mate); s.pairs.push(rankOf(card)); pair = rankOf(card); }
    else h.splice(Math.floor(Math.random() * (h.length + 1)), 0, card); // 引いたカードは自分の手札のどこかへ
    s.aim = null;
    pushEvent(m, { t: 'om_draw', uid, from, card, at, pair, left: h.length, fromLeft: fh.length });
    for (const u of [from, uid]) if (m.alive[u] && !s.hands[u].length && !s.out.includes(u)) { s.out.push(u); pushEvent(m, { t: 'om_out', uid: u, rank: s.out.length }); }
    if (checkEnd(m)) return;
    return beginTurn(m, isActive(m, uid) ? nextActive(m, uid) : nextActive(m, uid) || from);
  }
  throw new Error('bad action');
}

// ---- 推理勝ち抜け ----
export const canGuess = (m, uid) => !!(m.opts?.jiji && m.opts?.deduce && m.phase === 'round' && m.sub?.turn && isActive(m, uid));
function guess(m, uid, rank) {
  const s = m.sub;
  if (!canGuess(m, uid)) throw new Error('cannot guess');
  if (!RANKS.includes(rank)) throw new Error('bad rank');
  const ok = rankOf(s.jiji) === rank;
  if (!ok) {
    s.miss[uid] = (s.miss[uid] || 0) + 1;
    pushEvent(m, { t: 'om_guess', uid, rank, ok: false, miss: s.miss[uid] });
    if (s.miss[uid] >= 2) {
      s.turn = null;
      m.loser = { uid, text: `推理を2回外した（「${RANK_LABEL(rank)}」）` };
    }
    return;
  }
  // 正解：勝ち抜け。手札は次の人から1枚ずつランダムに配る
  const cards = shuffle(s.hands[uid].splice(0));
  s.up[uid] = [];
  s.out.push(uid);
  pushEvent(m, { t: 'om_guess', uid, rank, ok: true });
  pushEvent(m, { t: 'om_out', uid, rank: s.out.length, byGuess: true });
  const recv = [];
  let to = uid;
  for (const c of cards) {
    to = nextActive(m, to) || to;
    if (to === uid) break;
    s.hands[to].splice(Math.floor(Math.random() * (s.hands[to].length + 1)), 0, c);
    recv.push(to);
  }
  const discards = {};
  for (const u of new Set(recv)) discards[u] = discardPairs(s, u);
  pushEvent(m, { t: 'om_spread', from: uid, to: recv, discards, left: Object.fromEntries(m.seats.filter((u) => s.hands[u]).map((u) => [u, s.hands[u].length])) });
  for (const u of new Set(recv)) if (!s.hands[u].length && !s.out.includes(u)) { s.out.push(u); pushEvent(m, { t: 'om_out', uid: u, rank: s.out.length }); }
  if (checkEnd(m)) return;
  const t = s.turn;
  if (!isActive(m, t.uid)) beginTurn(m, nextActive(m, t.uid));
  else if (!isActive(m, t.from) || t.from !== nextActive(m, t.uid)) beginTurn(m, t.uid);
}

// ---- SHUFFLEボタン ----
export const DICE = [{ k: 1, d: 1, label: '右1' }, { k: 2, d: 1, label: '右2' }, { k: 1, d: -1, label: '左1' }, { k: 2, d: -1, label: '左2' }, { k: 0, label: 'MISS' }, { k: 0, label: 'MISS' }];
export const canShuffle = (m, uid) => !!(m.opts?.shuffleBtn && !m.opts?.jiji && m.phase === 'round' && m.sub?.turn
  && isActive(m, uid) && !m.sub.shufUsed?.[uid] && activeList(m).length >= 3 && m.sub.hands[uid].some((c) => rankOf(c) === 'joker'));
function shuffleHands(m, uid) {
  const s = m.sub;
  if (!canShuffle(m, uid)) throw new Error('cannot shuffle');
  (s.shufUsed ||= {})[uid] = true;
  const face = Math.floor(Math.random() * 6), f = DICE[face];
  const act = activeList(m); // 席順（右＝手番が進む方向）
  const moves = [];
  if (f.k) {
    const n = act.length, oldH = act.map((u) => s.hands[u]), oldU = act.map((u) => s.up[u] || []);
    act.forEach((u, i) => {
      const j = ((i - f.d * f.k) % n + n) % n; // f.k人ぶん手前の人の手札が回ってくる
      s.hands[u] = oldH[j]; s.up[u] = oldU[j];
      moves.push({ from: act[j], to: u });
    });
    s.aim = null;
  }
  pushEvent(m, { t: 'om_shuffle', face, label: f.label, moves, left: Object.fromEntries(act.map((u) => [u, s.hands[u].length])) });
}

// 公開情報（捨てられたペア）から見た「ジジ候補」
export function candidates(s) {
  const done = new Set(s.pairs);
  return RANKS.filter((r) => !done.has(r));
}

// ---- CPU ----
export const cpuDelay = () => 1800 + Math.random() * 1800; // 迷っているふり
export function cpuAction(m, uid) {
  const s = m.sub;
  if (canGuess(m, uid)) {
    const c = candidates(s), miss = s.miss[uid] || 0;
    if (c.length === 1) return { type: 'guess', rank: c[0] };
    if (miss === 0 && c.length <= 2 && Math.random() < 0.4) return { type: 'guess', rank: pick(c) };
  }
  if (canShuffle(m, uid) && Math.random() < 0.3) return { type: 'shuffle' };
  const fh = s.hands[s.turn.from];
  // 少し上にずらされたカードは「罠」かもしれない…CPUはやや避ける
  const up = new Set(s.up[s.turn.from] || []);
  const pool = fh.filter((id) => !up.has(id) || Math.random() < 0.4);
  return { type: 'draw', card: pick(pool.length ? pool : fh) };
}

export function describeEvent(ev, name) {
  switch (ev.t) {
    case 'om_setup': return `${ev.jiji ? 'ジジ抜き（1枚を伏せて抜いた）' : 'ババ抜き'} ／ スタート: ${name(ev.start)}`;
    case 'om_pairs0': {
      const t = Object.entries(ev.discards).filter(([, r]) => r.length).map(([u, r]) => `${name(u)} ${r.length}組`);
      return t.length ? `最初のペア捨て：${t.join('、')}` : null;
    }
    case 'om_draw': return `${name(ev.uid)} が ${name(ev.from)} から1枚引いた${ev.pair ? ` → ${RANK_LABEL(ev.pair)} のペアを捨てた` : ''}`;
    case 'om_out': return `${name(ev.uid)} 勝ち抜け（${ev.rank}抜け）`;
    case 'om_guess': return `${name(ev.uid)} の推理「ジジは ${RANK_LABEL(ev.rank)}」 → ${ev.ok ? '正解！' : `外れ（${ev.miss}回目）`}`;
    case 'om_pass': return ev.gives.length ? `ペアの片方を渡した（${ev.gives.length}枚）` : null;
    case 'om_shuffle': return `誰かが SHUFFLE！ → サイコロ「${ev.label}」`;
    case 'om_spread': return `${name(ev.from)} の手札を配った`;
    case 'om_last': return ev.jiji ? `抜かれていたカード（ジジ）は ${RANK_LABEL(ev.jiji.split('.')[0])}` : null;
    default: return null;
  }
}
