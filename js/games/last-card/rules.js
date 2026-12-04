// LAST CARD : ミニマムなUNO風ゲーム
import { pushEvent, aliveList } from '../../match.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const COLORS = ['r', 'b', 'g'];
export const COLOR_NAME = { r: '赤', b: '青', g: '緑' };
export const COLOR_HEX = { r: '#c8322a', b: '#2f63c8', g: '#2f9a48' };
const VALUES = ['1', '2', '3', '4', '5', '6', 'skip', 'rev', 'd2'];
const VLABEL = { skip: 'SKIP', rev: 'REVERSE', d2: 'DRAW 2', wild: 'WILD', wd4: 'WILD DRAW 4' };
export const vlabel = (v) => VLABEL[v] || v;

// 画像ID（r1, bskip, gd2, wild, wd4 …）
export const CARD_DEFS = {};
const CORNER = { skip: 'SK', rev: 'RV', d2: '+2' };
const DESC = { skip: '次の人を飛ばす', rev: '順番を逆にする', d2: '次の人に2枚引かせる' };
for (const c of COLORS) for (const v of VALUES) CARD_DEFS[c + v] = { label: VLABEL[v] || v, corner: CORNER[v] || v, color: c, value: v, bg: COLOR_HEX[c], ink: '#fff', type: /\d/.test(v) ? 'num' : 'sp', desc: DESC[v] || '' };
CARD_DEFS.wild = { label: 'WILD', corner: 'W', value: 'wild', bg: '#1c1816', ink: '#fff', type: 'sp', desc: '好きな色を指定する' };
CARD_DEFS.wd4 = { label: 'WILD DRAW 4', corner: '+4', value: 'wd4', bg: '#0e0b0a', ink: '#ffd060', type: 'sp', desc: '色を指定し、次の人に4枚引かせる' };

export const img = (id) => id.split('.')[0];
export const colorOf = (id) => CARD_DEFS[img(id)].color || null;
export const valueOf = (id) => CARD_DEFS[img(id)].value;
export const isWild = (id) => !colorOf(id);
export const isSymbol = (id) => !/^\d$/.test(valueOf(id));
export const cardName = (id) => (isWild(id) ? vlabel(valueOf(id)) : `${COLOR_NAME[colorOf(id)]}の${vlabel(valueOf(id))}`);

export const meta = {
  id: 'last-card',
  name: 'LAST CARD',
  subtitle: '最後までカードが残った者が撃たれる',
  minPlayers: 2,
  maxPlayers: 6,
  options: [
    { key: 'hand', label: '初期手札', type: 'number', min: 3, max: 9, default: 7 },
    { key: 'multi', label: 'まとめ出し', type: 'select', default: 'off',
      choices: [{ value: 'two', label: 'ON（2枚まで）' }, { value: 'off', label: 'OFF' }],
      note: '同じ数字・記号を2枚まとめて出せる（SKIP×2は2人飛ばし、REVERSE×2は元通り）' },
    { key: 'burst', label: 'バーストルール', type: 'bool', default: false,
      note: '手札が設定枚数以上になった瞬間にバースト（敗者）' },
    { key: 'burstN', label: 'バーストする枚数', type: 'number', min: 5, max: 30, default: 12, showIf: (o) => !!o.burst },
    { key: 'symbolOut', label: '記号あがり', type: 'bool', default: true,
      note: 'OFFだと、最後の1枚が記号カードの時は上がれず2枚ドロー' },
  ],
  rulesHtml: `
    <p>赤・青・緑の3色、各色 1〜6・SKIP・REVERSE・DRAW 2 が2枚ずつ、WILD 2枚、WILD DRAW 4 2枚（計58枚）のミニマムなUNO風ゲーム。</p>
    <ul>
      <li>場のカードと<b>同じ色</b>か<b>同じ数字・記号</b>、またはWILDを1ターンに1枚出す</li>
      <li>出さない（出せない）ときは1枚引く。<b>引いたそのカードだけ</b>は、出せるならすぐ出してもよい。出さないときは「パス」でターン終了</li>
      <li>手札が無くなったら勝ち抜け。<b>最後までカードが残った人が敗者</b></li>
      <li>SKIP：次の人を飛ばす ／ REVERSE：順番を逆に（2人の時はSKIPと同じ） ／ DRAW 2：次の人に2枚</li>
      <li>WILD：色を指定 ／ WILD DRAW 4：色を指定し、次の人に4枚</li>
    </ul>
    <h3>ドローの重ねがけ</h3>
    <ul>
      <li>DRAW 2 に DRAW 2 を重ねられる（色は問わない）</li>
      <li>DRAW 2 に WILD DRAW 4 を重ねられる。WILD DRAW 4 に WILD DRAW 4 も可</li>
      <li>WILD DRAW 4 に DRAW 2 を重ねるのは、<b>指定された色と同じ色</b>のときだけ</li>
      <li>重ねられない（重ねない）人は、たまった枚数を全部引いてターン終了</li>
    </ul>
    <h3>LAST CARD!</h3>
    <p>残り1枚になるカードを出す前に、<b>LAST CARD! ボタン</b>を押しておくこと（ボタンは常に表示。ドローの重ねがけの時も同じ）。忘れたまま残り1枚になると<b>3枚ドロー</b>。</p>
    <h3>オプション</h3>
    <ul>
      <li><b>まとめ出し</b>：同じ数字・記号を2枚まで同時に出せる。SKIP×2は2人飛ばし、REVERSE×2は元通り、DRAW 2×2は4枚</li>
      <li><b>バーストルール</b>：手札が設定枚数（既定12枚）以上になった瞬間にバーストして敗者</li>
      <li><b>記号あがり</b>：OFFなら、最後の1枚が記号カード（数字以外）の時は上がれず2枚ドロー</li>
    </ul>`,
};

const isActive = (m, u) => m.alive[u] && (m.sub.hands[u] || []).length > 0;
export const activeList = (m) => m.seats.filter((u) => isActive(m, u));
function stepFrom(m, uid, k) { // uid から dir 方向に k 人先の参加者
  const s = m.sub, n = m.seats.length;
  let i = m.seats.indexOf(uid), left = k;
  for (let guard = 0; guard < n * (k + 2) && left > 0; guard++) {
    i = (i + s.dir + n) % n;
    if (isActive(m, m.seats[i])) left -= 1;
  }
  return m.seats[i];
}

function refill(s) {
  if (s.deck.length) return;
  if (s.discard.length <= 1) return;
  const top = s.discard.pop();
  s.deck = shuffle(s.discard.splice(0));
  s.discard = [top];
  s.reshuffled = (s.reshuffled || 0) + 1;
}
// バースト判定（ドローの直後に呼ぶ）。バーストしたら true
function burst(m, uid) {
  const o = m.opts || {};
  if (!o.burst) return false;
  const lim = Math.max(5, Math.min(30, o.burstN ?? 12));
  const n = m.sub.hands[uid].length;
  if (n < lim) return false;
  m.sub.turn = null;
  pushEvent(m, { t: 'lc_burst', uid, n, lim });
  m.loser = { uid, text: `バースト！（手札${n}枚 ≥ ${lim}枚）` };
  return true;
}
function drawN(m, uid, n) {
  const s = m.sub, got = [];
  for (let i = 0; i < n; i++) { refill(s); if (!s.deck.length) break; const c = s.deck.pop(); s.hands[uid].push(c); got.push(c); }
  return got;
}

export function startRound(m) {
  const al = aliveList(m), o = m.opts || {};
  const deck = [];
  for (const id of Object.keys(CARD_DEFS)) for (let k = 1; k <= 2; k++) deck.push(`${id}.${k}`);
  shuffle(deck);
  const hands = {};
  for (const u of al) hands[u] = [];
  const hn = Math.max(3, Math.min(9, o.hand ?? 7));
  for (let k = 0; k < hn; k++) for (const u of al) hands[u].push(deck.pop());
  // 最初の場札は数字カードになるまでめくる
  let i = deck.length - 1; while (i > 0 && isSymbol(deck[i])) i--;
  const first = deck.splice(i, 1)[0];
  m.sub = { deck, discard: [first], hands, color: colorOf(first), dir: 1, pend: 0, pendKind: null, declared: {}, out: [], turn: null, turnNo: 0, drawn: null };
  const start = (m.prevLoser && m.seats.includes(m.prevLoser) && m.alive[m.prevLoser]) ? m.prevLoser : pick(al);
  pushEvent(m, { t: 'lc_setup', players: al, hand: hn, first, start, deck: deck.length });
  beginTurn(m, start);
}

function beginTurn(m, uid) {
  const s = m.sub;
  s.turnNo += 1;
  s.turn = { uid, no: s.turnNo };
  s.drawn = null;
  pushEvent(m, { t: 'lc_turn', uid, pend: s.pend, color: s.color, dir: s.dir });
}

export function currentActor(m) {
  if (m.phase !== 'round' || !m.sub?.turn) return null;
  return m.sub.turn.uid;
}

export const topCard = (s) => s.discard[s.discard.length - 1];
// 1枚目として出せるか
export function canPlayFirst(s, id) {
  const top = topCard(s), v = valueOf(id);
  if (s.pend > 0) {
    if (v === 'wd4') return true;
    if (v === 'd2') return s.pendKind === 'd2' || colorOf(id) === s.color;
    return false;
  }
  if (isWild(id)) return true;
  return colorOf(id) === s.color || v === valueOf(top);
}
// まとめ出しの組み合わせとして正しいか（order[0] が先に出て、order[last] が一番上になる）
export function validPlay(m, ids) {
  const s = m.sub, multi = (m.opts?.multi ?? 'off') === 'two';
  if (!ids.length || ids.length > (multi ? 2 : 1)) return false;
  if (!canPlayFirst(s, ids[0])) return false;
  if (ids.length === 2 && valueOf(ids[0]) !== valueOf(ids[1])) return false;
  return true;
}

export function applyAction(m, uid, a) {
  const s = m.sub;
  if (!s) throw new Error('no round');
  if (a.type === 'declare') { // LAST CARD! の宣言（いつでも押せる）
    if (!isActive(m, uid)) throw new Error('not playing');
    s.declared[uid] = true;
    return;
  }
  if (!s.turn || s.turn.uid !== uid) throw new Error('not your turn');
  const h = s.hands[uid];
  if (a.type === 'play') {
    const ids = (a.cards || []).slice();
    if (ids.some((id) => !h.includes(id)) || new Set(ids).size !== ids.length) throw new Error('bad cards');
    if (s.drawn && (ids.length !== 1 || ids[0] !== s.drawn)) throw new Error('only the drawn card');
    if (!validPlay(m, ids)) throw new Error('cannot play');
    const last = ids[ids.length - 1];
    if (isWild(last) && !COLORS.includes(a.color)) throw new Error('choose color');
    for (const id of ids) h.splice(h.indexOf(id), 1);
    s.discard.push(...ids);
    s.color = isWild(last) ? a.color : colorOf(last);
    const v = valueOf(last), n = ids.length;
    pushEvent(m, { t: 'lc_play', uid, cards: ids, color: s.color, left: h.length });
    // LAST CARD 宣言チェック
    const said = !!s.declared[uid] || !!a.declare;
    s.declared[uid] = false;
    if (h.length === 1) {
      if (said) pushEvent(m, { t: 'lc_last', uid });
      else { const got = drawN(m, uid, 3); pushEvent(m, { t: 'lc_draw', uid, n: got.length, left: h.length, reason: 'forgot', deck: s.deck.length }); if (burst(m, uid)) return; }
    }
    // 記号あがり禁止
    if (!h.length && !(m.opts?.symbolOut ?? true) && ids.some(isSymbol)) {
      const got = drawN(m, uid, 2);
      pushEvent(m, { t: 'lc_draw', uid, n: got.length, left: h.length, reason: 'symbol', deck: s.deck.length });
      if (burst(m, uid)) return;
    }
    // 効果
    let skip = 0;
    if (v === 'd2' || v === 'wd4') { s.pend += (v === 'd2' ? 2 : 4) * n; s.pendKind = v; pushEvent(m, { t: 'lc_pend', pend: s.pend }); }
    if (v === 'skip') { skip = n; pushEvent(m, { t: 'lc_skip', uid, n }); }
    if (v === 'rev') {
      if (n % 2 === 1) s.dir *= -1;
      pushEvent(m, { t: 'lc_rev', dir: s.dir, n });
      if (n % 2 === 1 && activeList(m).length + (h.length ? 0 : 1) === 2) skip = 1; // 2人ならSKIP扱い
    }
    let outNow = false;
    if (!h.length) { s.out.push(uid); outNow = true; pushEvent(m, { t: 'lc_out', uid, rank: s.out.length }); }
    if (checkEnd(m)) return;
    return beginTurn(m, stepFrom(m, uid, 1 + skip));
  }
  if (a.type === 'draw') {
    if (s.drawn) throw new Error('already drew');
    if (s.pend > 0) { // たまったドローを全部引く
      const n = s.pend; s.pend = 0; s.pendKind = null;
      const got = drawN(m, uid, n);
      s.declared[uid] = false;
      pushEvent(m, { t: 'lc_draw', uid, n: got.length, left: h.length, reason: 'pend', deck: s.deck.length });
      if (burst(m, uid)) return;
      return beginTurn(m, stepFrom(m, uid, 1));
    }
    const got = drawN(m, uid, 1);
    s.declared[uid] = false;
    pushEvent(m, { t: 'lc_draw', uid, n: got.length, left: h.length, reason: 'normal', deck: s.deck.length });
    if (burst(m, uid)) return;
    // 引いたカードが出せても出せなくても、必ず「出す／パス」を本人に選ばせる（すぐ次へ進むと出せないことがバレるため）
    if (got.length) { s.drawn = got[0]; pushEvent(m, { t: 'lc_drawn', uid }); return; }
    return beginTurn(m, stepFrom(m, uid, 1));
  }
  if (a.type === 'keep') {
    if (!s.drawn) throw new Error('nothing drawn');
    pushEvent(m, { t: 'lc_pass', uid });
    return beginTurn(m, stepFrom(m, uid, 1));
  }
  throw new Error('bad action');
}

function checkEnd(m) {
  const act = activeList(m);
  if (act.length > 1) return false;
  m.sub.turn = null;
  if (act[0]) {
    m.loser = { uid: act[0], text: `最後までカードが残った（${m.sub.hands[act[0]].length}枚）` };
    pushEvent(m, { t: 'lc_end', uid: act[0], cards: m.sub.hands[act[0]].slice() });
  }
  return true;
}

// ---- CPU ----
export const cpuDelay = () => 900 + Math.random() * 900;
export function cpuAction(m, uid) {
  const s = m.sub, h = s.hands[uid];
  const multi = (m.opts?.multi ?? 'off') === 'two';
  const favColor = () => {
    const c = { r: 0, b: 0, g: 0 };
    for (const id of h) if (colorOf(id)) c[colorOf(id)]++;
    return COLORS.slice().sort((a, b) => c[b] - c[a])[0];
  };
  const willLeave = (n) => h.length - n;
  const declare = (n) => willLeave(n) === 1 && Math.random() < 0.88; // たまに言い忘れる
  if (s.drawn) {
    if (canPlayFirst(s, s.drawn) && Math.random() < 0.85) {
      return { type: 'play', cards: [s.drawn], color: favColor(), declare: declare(1) };
    }
    return { type: 'keep' };
  }
  const ok = h.filter((id) => canPlayFirst(s, id));
  if (!ok.length) return { type: 'draw' };
  // ワイルドは温存気味
  ok.sort((a, b) => (isWild(a) ? 1 : 0) - (isWild(b) ? 1 : 0) || (isSymbol(b) ? 1 : 0) - (isSymbol(a) ? 1 : 0));
  const first = s.pend > 0 ? ok[0] : (Math.random() < 0.8 ? ok[0] : pick(ok));
  let cards = [first];
  if (multi) {
    const mate = h.find((id) => id !== first && valueOf(id) === valueOf(first));
    if (mate && Math.random() < 0.7) cards = [first, mate];
  }
  return { type: 'play', cards, color: favColor(), declare: declare(cards.length) };
}

export function describeEvent(ev, name) {
  switch (ev.t) {
    case 'lc_setup': return `手札 ${ev.hand}枚 ／ 最初の場札：${cardName(ev.first)} ／ スタート: ${name(ev.start)}`;
    case 'lc_play': return `${name(ev.uid)} ▶ ${ev.cards.map(cardName).join('＋')}${isWild(ev.cards[ev.cards.length - 1]) ? `（${COLOR_NAME[ev.color]}を指定）` : ''}`;
    case 'lc_pass': return `${name(ev.uid)} はパス`;
    case 'lc_last': return `${name(ev.uid)}「LAST CARD!」`;
    case 'lc_draw': return ev.reason === 'forgot' ? `${name(ev.uid)} は宣言忘れで ${ev.n}枚ドロー` : ev.reason === 'symbol' ? `${name(ev.uid)} は記号で上がれず ${ev.n}枚ドロー` : `${name(ev.uid)} が ${ev.n}枚ドロー`;
    case 'lc_burst': return `${name(ev.uid)} バースト！（${ev.n}枚）`;
    case 'lc_out': return `${name(ev.uid)} 勝ち抜け（${ev.rank}抜け）`;
    case 'lc_rev': return ev.n === 2 ? 'REVERSE×2 — 順番は元のまま' : '順番が逆になった';
    default: return null;
  }
}
