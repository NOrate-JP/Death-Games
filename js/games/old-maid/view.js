// OLD MAID : 表示（相手の手札から引く・自分の手札の並べ替え／持ち上げ・推理）
import * as THREE from 'three';
import { CARD_DEFS, RANKS, RANK_LABEL, rankOf, canGuess, canShuffle, candidates, DICE } from './rules.js';
import { preloadCards, cardCanvas, cardURL } from '../../card-art.js';
import { TABLE_Y } from '../../scene/scene.js';
import { sfx } from '../../audio.js';
import { fitRow } from '../../hand-ui.js';
import { HandMirror } from '../../hand-sync.js';

const KEY = 'old-maid';

export async function createView(ctx) {
  const v = new OldMaidView(ctx);
  await v.init();
  return v;
}

class OldMaidView {
  constructor(ctx) {
    this.ctx = ctx;
    this.inputOn = false;
    this.lastM = null;
    this.myEls = new Map();
    this.tgEls = new Map();
    this.local = null;      // 送信済みで反映待ちの並び { order, up, t }
    this.hideIds = new Set(); // 演出待ちで表示しないカード（相手の手札）
    this.mirror = new HandMirror(); // 自分の手札の見た目を演出と同期
  }

  async init() {
    await preloadCards(KEY, CARD_DEFS);
    const sc = this.ctx.scene;
    sc.setBackCanvas(cardCanvas(KEY, 'back'));
    // 捨てられたペアの山
    this.pairG = new THREE.Group(); this.pairG.position.set(0, TABLE_Y, 0);
    sc.props.add(this.pairG);
    this.buildHud();
    this._cpuAim = setInterval(() => this.fakeAim(), 420);
  }

  addPairMesh(rank) {
    const sc = this.ctx.scene;
    const k = this.pairG.children.length;
    for (let j = 0; j < 2; j++) {
      const c = sc.makeCard(`${KEY}:${rank}`, cardCanvas(KEY, rank), 0.16);
      c.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      c.position.set((Math.random() - 0.5) * 0.24, 0.003 + k * 0.0016 + j * 0.0008, (Math.random() - 0.5) * 0.2);
      this.pairG.add(c);
    }
  }
  resetPairs(list) {
    while (this.pairG.children.length) this.pairG.remove(this.pairG.children[0]);
    for (const r of list) this.addPairMesh(r);
  }

  // ---------- HUD ----------
  buildHud() {
    const h = this.ctx.hud;
    h.innerHTML = `
      <div class="om-board" id="omBoard"></div>
      <div class="cc-turn om" id="omTurn"></div>
      <div class="om-target" id="omTarget"><div class="om-tl" id="omTl"></div><div class="om-row" id="omTrow"></div></div>
      <div class="om-tools" id="omTools"></div>
      <div class="om-mine" id="omMine"></div>
      <div class="om-dice" id="omDice"></div>`;
    this.el = Object.fromEntries(['Board', 'Turn', 'Target', 'Tl', 'Trow', 'Tools', 'Mine', 'Dice'].map((k) => [k.toLowerCase(), h.querySelector('#om' + k)]));
    this.bindDrag();
  }

  // 捨てられたペア（推理の手がかり）
  renderBoard(m) {
    const s = m.sub; if (!s?.hands) { this.el.board.innerHTML = ''; return; }
    const done = {};
    for (const r of s.pairs) done[r] = (done[r] || 0) + 1;
    const cand = candidates(s);
    const jiji = !!m.opts?.jiji;
    this.el.board.innerHTML = `<div class="om-bh">捨てられたペア</div><div class="om-grid">${RANKS.map((r) => `<span class="${done[r] ? 'done' : ''} ${jiji && cand.length <= 3 && !done[r] ? 'cand' : ''}">${RANK_LABEL(r)}</span>`).join('')}</div>`
      + (jiji ? `<div class="om-bn">ジジ抜き：1枚が伏せて抜かれている</div>` : '')
      + `<div class="om-left">${m.seats.filter((u) => m.alive[u]).map((u) => `<div class="${(s.hands[u] || []).length ? '' : 'clear'}">${this.ctx.name(u)}<b>${(s.hands[u] || []).length ? `${s.hands[u].length}枚` : '抜け'}</b>${s.miss?.[u] ? `<i>推理ミス${s.miss[u]}</i>` : ''}</div>`).join('')}</div>`;
  }

  showTurn(m) {
    const s = m.sub, t = m.phase === 'round' ? s?.turn : null;
    for (const u of m.seats) this.ctx.scene.setSeatStatus(u, { active: u === t?.uid });
    const me = this.ctx.me;
    if (!t) { this.el.turn.textContent = ''; return; }
    const mine = t.uid === me;
    this.el.turn.className = 'cc-turn om' + (mine ? ' mine' : '');
    this.el.turn.textContent = mine ? `▶ ${this.ctx.name(t.from)} の手札から1枚引く` : t.from === me ? `${this.ctx.name(t.uid)} があなたの手札から引こうとしている…` : `${this.ctx.name(t.uid)} が ${this.ctx.name(t.from)} から引く`;
  }

  // ---------- 相手（引かれる側）の手札 ----------
  renderTarget(m) {
    const s = m.sub, t = m.phase === 'round' ? s?.turn : null, me = this.ctx.me;
    const box = this.el.target;
    if (!t || t.from === me || !s.hands[t.from] || this.holdTarget) { box.classList.remove('on'); this.el.trow.innerHTML = ''; this.tgEls.clear(); return; }
    box.classList.add('on');
    const mine = t.uid === me && this.inputOn;
    box.classList.toggle('mine', mine);
    this.el.tl.textContent = `${this.ctx.name(t.from)} の手札${mine ? '　— 1枚選んでクリック' : ''}`;
    const row = this.el.trow, cards = s.hands[t.from].filter((id) => !this.hideIds.has(id));
    const up = new Set(s.up[t.from] || []);
    const keep = new Set(); let prev = null;
    for (const id of cards) {
      keep.add(id);
      let b = this.tgEls.get(id);
      if (!b) {
        b = document.createElement('button'); b.className = 'om-back';
        b.innerHTML = `<img src="${cardURL(KEY, 'back')}" draggable="false"><i class="om-hand">▼</i>`;
        b.onpointerenter = (e) => { if (e.pointerType === 'mouse') this.hoverTarget(id); }; // タップ時の疑似マウスイベントは無視
        b.onpointerdown = (e) => { b._touch = e.pointerType !== 'mouse'; };
        // タッチ：1回目のタップで手をかける（全員に見える）→ 同じカードをもう一度タップで引く
        b.onclick = () => { if (b._touch && this._hover !== id) { this.hoverTarget(id); return; } this.drawCard(id); };
        this.tgEls.set(id, b);
      }
      b.classList.toggle('up', up.has(id));
      b.classList.toggle('can', mine);
      const want = prev ? prev.nextSibling : row.firstChild;
      if (want !== b) row.insertBefore(b, want);
      prev = b;
    }
    for (const [id, b] of this.tgEls) if (!keep.has(id)) { b.remove(); this.tgEls.delete(id); }
    fitRow(row, cards, 78, -6);
    this.renderAim(m);
  }
  aimCard(m) {
    const s = m?.sub, t = s?.turn;
    if (!t) return null;
    if (t.uid === this.ctx.me) return this._hover || null;
    if (m.cpu[t.uid]) return this._fake || null;
    return s.aim?.uid === t.uid ? s.aim.card : null;
  }
  renderAim(m) {
    const a = this.aimCard(m);
    for (const [id, b] of this.tgEls) b.classList.toggle('aim', id === a);
    for (const [id, b] of this.myEls) b.classList.toggle('aim', id === a && m?.sub?.turn?.from === this.ctx.me);
  }
  hoverTarget(id) {
    const m = this.lastM;
    if (!this.inputOn || m?.sub?.turn?.uid !== this.ctx.me) return;
    this._hover = id; this.renderAim(m);
    // 手をかけているカードを全員に送る（間引き）
    this._aimWant = id;
    if (this._aimT) return;
    this._aimT = setTimeout(() => {
      this._aimT = null;
      if (this._aimWant !== this._aimSent && this.inputOn) { this._aimSent = this._aimWant; this.ctx.send({ type: 'aim', card: this._aimWant }, { quiet: true }); }
    }, 160);
  }
  fakeAim() { // CPUが迷っている様子（各端末の演出）
    const m = this.ctx.getMatch(), t = m?.sub?.turn;
    if (!t || !m.cpu[t.uid] || m.phase !== 'round') { if (this._fake) { this._fake = null; this.renderAim(m); } return; }
    const h = m.sub.hands[t.from] || [];
    if (!h.length) return;
    if (!this._fake || Math.random() < 0.6) this._fake = h[Math.floor(Math.random() * h.length)];
    this.renderAim(m);
  }
  drawCard(id) {
    const m = this.lastM;
    if (!this.inputOn || m?.sub?.turn?.uid !== this.ctx.me) return;
    this.inputOn = false;
    clearTimeout(this._aimT); this._aimT = null;
    this.ctx.send({ type: 'draw', card: id });
  }

  // ---------- 自分の手札（ドラッグで並べ替え／クリックで持ち上げ） ----------
  myState(m) {
    const s = m.sub, me = this.ctx.me;
    let order = (s.hands[me] || []).slice(), up = (s.up[me] || []).slice();
    if (this.mirror.active) return { order: this.mirror.view(order), up: up.filter((id) => this.mirror.disp.includes(id)) };
    if (this.local) {
      const same = this.local.order.length === order.length && this.local.order.every((id) => order.includes(id));
      if (same && Date.now() - this.local.t < 2500) {
        if (this.local.order.join() === order.join() && this.local.up.join() === up.join()) this.local = null;
        else { order = this.local.order.slice(); up = this.local.up.slice(); }
      } else this.local = null;
    }
    return { order, up };
  }
  renderMine(m) {
    const s = m?.sub, me = this.ctx.me, box = this.el.mine;
    if (this.dragging) return;
    if (!s?.hands || !m.alive[me] || !s.hands[me]) { box.innerHTML = ''; this.myEls.clear(); this.el.tools.innerHTML = ''; return; }
    const { order, up } = this.myState(m);
    this.mirror.shown = order.slice();
    const upS = new Set(up);
    const keep = new Set(); let prev = null;
    for (const id of order) {
      keep.add(id);
      let b = this.myEls.get(id);
      if (!b) {
        b = document.createElement('div'); b.className = 'om-card';
        b.dataset.id = id;
        b.innerHTML = `<img src="${cardURL(KEY, rankOf(id))}" draggable="false"><i class="om-hand">▼</i>`;
        this.myEls.set(id, b);
      }
      b.classList.toggle('up', upS.has(id));
      const want = prev ? prev.nextSibling : box.firstChild;
      if (want !== b) box.insertBefore(b, want);
      prev = b;
    }
    for (const [id, b] of this.myEls) if (!keep.has(id)) { b.remove(); this.myEls.delete(id); }
    fitRow(box, order, 96, -4);
    this.renderTools(m);
    this.renderAim(m);
  }
  renderTools(m) {
    const me = this.ctx.me, s = m?.sub;
    if (!s?.hands?.[me]?.length || m.phase !== 'round') { this.el.tools.innerHTML = ''; return; }
    const g = canGuess(m, me), sh = canShuffle(m, me);
    const key = `${g}:${sh}:${s.miss?.[me] || 0}`;
    if (this._toolKey === key && this.el.tools.innerHTML) return;
    this._toolKey = key;
    this.el.tools.innerHTML = `<button class="btn om-shuf" id="omShuf">シャッフル</button>`
      + (sh ? `<button class="btn om-sbtn" id="omSbtn">SHUFFLE（匿名・1回だけ）</button>` : '')
      + (g ? `<button class="btn om-guess" id="omGuess">ジジを推理する${s.miss?.[me] ? '（次に外すと負け）' : ''}</button>` : '')
      + `<div class="om-hint">ドラッグで並べ替え ／ クリック（タップ）で少し上にずらす</div>`;
    this.el.tools.querySelector('#omShuf').onclick = () => {
      const st = this.myState(this.lastM);
      const o = st.order.slice();
      for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
      sfx.rattle?.(6);
      this.commit(o, st.up);
    };
    const sb = this.el.tools.querySelector('#omSbtn');
    if (sb) sb.onclick = async () => {
      const c = await this.ctx.choose('SHUFFLEボタンを押す？（誰が押したかは公開されない）', [{ value: 'y', label: 'サイコロを振って手札を回す' }]);
      if (!c || !canShuffle(this.ctx.getMatch(), me)) return;
      sb.remove();
      this.ctx.send({ type: 'shuffle' });
    };
    const gb = this.el.tools.querySelector('#omGuess');
    if (gb) gb.onclick = async () => {
      const mm = this.lastM;
      const r = await this.ctx.choose(`ジジ（伏せて抜かれたカード）は？${mm.sub.miss?.[me] ? '　※次に外すと即敗北' : '　※1回目の外れはセーフ'}`, RANKS.map((x) => ({ value: x, label: RANK_LABEL(x) + (mm.sub.pairs.includes(x) ? '（ペア捨て済み）' : '') })));
      if (!r || !canGuess(this.ctx.getMatch(), me)) return;
      this.ctx.send({ type: 'guess', rank: r });
    };
  }
  commit(order, up) {
    this.local = { order: order.slice(), up: up.slice(), t: Date.now() };
    this.renderMine(this.lastM);
    this.ctx.send({ type: 'arrange', order, up }, { quiet: true });
  }
  bindDrag() {
    const box = this.el.mine;
    box.addEventListener('pointerdown', (e) => {
      const c = e.target.closest('.om-card'); if (!c) return;
      e.preventDefault();
      const st = { id: c.dataset.id, x0: e.clientX, moved: false, el: c };
      this._drag = st;
      try { box.setPointerCapture(e.pointerId); } catch (_) { /* 無視 */ }
    });
    box.addEventListener('pointermove', (e) => {
      const st = this._drag; if (!st) return;
      const dx = e.clientX - st.x0;
      if (!st.moved && Math.abs(dx) > 8) { st.moved = true; this.dragging = true; st.el.classList.add('drag'); }
      if (!st.moved) return;
      const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--uiz')) || 1;
      st.el.style.transform = `translateX(${dx / z}px)`;
      // 指の位置に応じて並び順を入れ替える
      const others = [...box.querySelectorAll('.om-card')].filter((x) => x !== st.el);
      let before = null;
      for (const o of others) { const r = o.getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { before = o; break; } }
      const r0 = st.el.getBoundingClientRect();
      if ((before ? before !== st.el.nextSibling : st.el !== box.lastElementChild)) {
        box.insertBefore(st.el, before);
        const r1 = st.el.getBoundingClientRect();
        st.x0 += r1.left - r0.left; st.el.style.transform = `translateX(${(e.clientX - st.x0) / z}px)`;
      }
    });
    const end = () => {
      const st = this._drag; if (!st) return;
      this._drag = null; this.dragging = false;
      st.el.classList.remove('drag'); st.el.style.transform = '';
      const m = this.lastM; if (!m?.sub) return;
      const cur = this.myState(m);
      const order = [...box.querySelectorAll('.om-card')].map((x) => x.dataset.id);
      let up = cur.up.slice();
      if (!st.moved) { up = up.includes(st.id) ? up.filter((x) => x !== st.id) : [...up, st.id]; sfx.click?.(); }
      this.commit(order, up);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }

  // ---------- 同期 ----------
  setInput(on, m) {
    this.inputOn = on; this.lastM = m;
    if (!on) this._hover = null;
    this.renderTarget(m);
  }
  sync(m) {
    this.lastM = m;
    const s = m.sub; if (!s?.hands) return;
    this.hideIds.clear();
    this.mirror.release();
    for (const u of m.seats) this.ctx.scene.setHandCount(u, m.alive[u] ? (s.hands[u] || []).length : 0);
    if (this.pairG.children.length !== s.pairs.length * 2) this.resetPairs(s.pairs);
    this.renderBoard(m); this.showTurn(m); this.renderTarget(m); this.renderMine(m);
  }
  onQueue(evs, m) {
    // これから演出するカードは先に隠しておく
    for (const e of evs) if (e.t === 'om_draw') this.hideIds.add(e.card);
    if (evs.some((e) => e.t === 'om_setup')) { this.holdTarget = true; this.el.target.classList.remove('on'); }
    if (evs.some((e) => e.t === 'om_setup')) { this.mirror.disp = []; this.el.tools.innerHTML = ''; this._toolKey = null; }
    else this.mirror.hold();
    this.renderMine(m);
  }

  // ---------- 演出 ----------
  async animate(ev, m) {
    const sc = this.ctx.scene, name = this.ctx.name, me = this.ctx.me;
    this.lastM = m;
    switch (ev.t) {
      case 'om_setup': {
        this.resetPairs([]);
        this.el.target.classList.remove('on');
        for (const u of m.seats) sc.setHandCount(u, 0);
        await this.ctx.banner('OLD MAID', `${ev.jiji ? 'ジジ抜き — 1枚が伏せて抜かれた' : '最後までカードを持っていた者が撃たれる'}　／　スタート：${name(ev.start)}`, 1800);
        if (ev.jiji) { sfx.bust(); this.ctx.popText('山札から1枚、伏せたまま抜き取った…', 'r'); }
        const maxN = Math.max(...Object.values(ev.dealt));
        const mine0 = (ev.hands0?.[me] || []).slice();
        this.mirror.disp = []; this.renderMine(m);
        await sc.dealCards(ev.players, maxN, (u, k) => {
          if (k > ev.dealt[u]) return;
          sc.setHandCount(u, k);
          if (u === me && mine0.length) { this.mirror.arrive(null, 1, mine0); this.renderMine(m); }
        });
        return;
      }
      case 'om_pairs0': {
        for (const r of ev.discards[me] || []) this.dropRank(r, 2);
        this.renderMine(m);
        for (const [u, rs] of Object.entries(ev.discards)) {
          for (const r of rs) this.flyPair(u, r);
          if (rs.length) sfx.card();
        }
        await sc.wait(700);
        for (const [u, n] of Object.entries(ev.left)) sc.setHandCount(u, n);
        this.renderMine(m); this.renderBoard(m);
        const mine = ev.discards[me];
        if (mine) this.ctx.popText(mine.length ? `ペアを ${mine.length}組 捨てた（残り ${ev.left[me]}枚）` : 'ペアは無かった');
        await sc.wait(500);
        return;
      }
      case 'om_turn': {
        this.holdTarget = false; this.renderTarget(m);
        this.showTurn({ ...m, sub: { ...m.sub, turn: { uid: ev.uid, from: ev.from } } });
        if (ev.uid === me) sfx.tick();
        await sc.wait(150);
        return;
      }
      case 'om_draw': {
        const b = this.tgEls.get(ev.card);
        if (b) { b.classList.add('taken'); }
        const mineDraw = ev.uid === me, mineLost = ev.from === me;
        if (mineLost) { const el = this.myEls.get(ev.card); if (el) el.classList.add('taken'); setTimeout(() => { this.mirror.leave(ev.card); this.renderMine(m); }, 300); }
        const mesh = sc.makeCard('__back', cardCanvas(KEY, 'back'), 0.14);
        sfx.card();
        sc.setHandCount(ev.from, ev.fromLeft); // 抜かれた瞬間に減る
        await sc.flyCard(mesh, ev.from, sc.handWorldPos(ev.uid), 0, 520); sc.scene.remove(mesh);
        sc.setHandCount(ev.uid, sc.getHandCount(ev.uid) + 1); // 届いた瞬間に増える
        if (mineDraw) { this.arriveAt(m, ev.card); this.renderMine(m); }
        if (mineDraw) await this.ctx.reveal({ img: cardURL(KEY, rankOf(ev.card)), text: `引いたのは ${RANK_LABEL(rankOf(ev.card))}${ev.pair ? ' — ペア！' : ''}`, ms: 900 });
        else if (mineLost) this.ctx.popText(`${RANK_LABEL(rankOf(ev.card))} を引かれた`, rankOf(ev.card) === 'joker' ? 'g' : 'r');
        this.hideIds.delete(ev.card);
        if (ev.pair) {
          if (mineDraw) { this.dropRank(ev.pair, 2); this.renderMine(m); }
          this.flyPair(ev.uid, ev.pair);
          sfx.card();
          this.ctx.popText(`${name(ev.uid)}：${RANK_LABEL(ev.pair)} のペア`);
          await sc.wait(550);
        }
        sc.setHandCount(ev.uid, ev.left);
        this.renderBoard(m);
        return;
      }
      case 'om_pass': {
        for (const g of ev.gives) {
          const mesh = sc.makeCard('__back', cardCanvas(KEY, 'back'), 0.14);
          if (g.from === me && g.card) { this.mirror.leave(g.card); this.renderMine(m); }
          sc.setHandCount(g.from, Math.max(0, sc.getHandCount(g.from) - 1));
          sc.flyCard(mesh, g.from, sc.handWorldPos(g.to), 0, 520).then(() => {
            sc.scene.remove(mesh); sc.setHandCount(g.to, sc.getHandCount(g.to) + 1);
            if (g.to === me && g.card) { this.mirror.arrive(null, 1, [g.card]); this.renderMine(m); }
          });
        }
        if (ev.gives.length) { sfx.deal(); this.ctx.popText('揃ったペアの片方を、引く相手へ渡す'); await sc.wait(900); }
        for (const [u, n] of Object.entries(ev.left)) sc.setHandCount(u, n);
        return;
      }
      case 'om_shuffle': {
        sfx.special();
        await this.ctx.banner('SHUFFLE', '誰かがボタンを押した…', 1300, 'blue');
        await this.rollDice(ev.face);
        if (!ev.moves.length) { sfx.bust(); this.ctx.popText('MISS — 何も起こらない'); await sc.wait(700); this.el.dice.className = 'om-dice'; return; }
        this.ctx.popText(`${ev.label}！ 全員の手札が回る`, 'r');
        await Promise.all(ev.moves.filter((x) => x.from !== x.to).map(async (x) => {
          const mesh = sc.makeCard('__back', cardCanvas(KEY, 'back'), 0.16);
          await sc.flyCard(mesh, x.from, sc.handWorldPos(x.to), 0, 700); sc.scene.remove(mesh);
        }));
        sfx.rattle?.(8);
        if (this.mirror.active) this.mirror.disp = (m.sub?.hands?.[me] || []).slice(); // 回ってきた手札
        for (const [u, n] of Object.entries(ev.left)) sc.setHandCount(u, n);
        this.el.dice.className = 'om-dice';
        this.local = null; this.renderMine(m); this.renderTarget(m); this.renderBoard(m);
        return;
      }
      case 'om_out': sfx.special(); await this.ctx.banner(`${name(ev.uid)} 勝ち抜け`, ev.byGuess ? '推理的中' : `${ev.rank}抜け`, 1300); return;
      case 'om_guess': {
        if (ev.ok) { sfx.special(); await this.ctx.banner(`${name(ev.uid)} の推理`, `「ジジは ${RANK_LABEL(ev.rank)}」 — 正解！`, 1600, 'blue'); }
        else {
          sfx.bust();
          await this.ctx.banner(`${name(ev.uid)} の推理`, `「ジジは ${RANK_LABEL(ev.rank)}」 — 外れ${ev.miss >= 2 ? '（2回目）' : '（1回目はセーフ）'}`, 1600, 'red');
        }
        this.renderBoard(m);
        return;
      }
      case 'om_spread': {
        if (ev.from === me && this.mirror.active) { this.mirror.disp = []; this.renderMine(m); }
        let left = sc.getHandCount(ev.from);
        for (const u of ev.to) {
          const mesh = sc.makeCard('__back', cardCanvas(KEY, 'back'), 0.14);
          sfx.deal();
          sc.setHandCount(ev.from, Math.max(0, --left));
          await sc.flyCard(mesh, ev.from, sc.handWorldPos(u), 0, 320); sc.scene.remove(mesh);
          sc.setHandCount(u, sc.getHandCount(u) + 1);
          if (u === me) { this.mirror.arrive(m.sub?.hands?.[me]); this.renderMine(m); }
        }
        sc.setHandCount(ev.from, 0);
        for (const r of ev.discards[me] || []) this.dropRank(r, 2);
        for (const [u, rs] of Object.entries(ev.discards)) for (const r of rs) this.flyPair(u, r);
        for (const [u, n] of Object.entries(ev.left)) sc.setHandCount(u, n);
        this.renderMine(m); this.renderBoard(m);
        await sc.wait(500);
        return;
      }
      case 'om_last': {
        const r = rankOf(ev.cards[0]);
        await this.ctx.reveal({ img: cardURL(KEY, r), text: `${name(ev.uid)} の手に残ったのは ${RANK_LABEL(r)}`, ms: 1700, forced: true });
        if (ev.jiji) { this.ctx.popText(`伏せられていたのは ${RANK_LABEL(rankOf(ev.jiji))}`, 'b'); await sc.wait(900); }
        return;
      }
    }
  }
  // 自分の手札（見た目）から、指定ランクのカードを n 枚取り除く
  dropRank(rank, n) {
    if (!this.mirror.active) return;
    for (let k = 0; k < n; k++) { const i = this.mirror.disp.findIndex((id) => rankOf(id) === rank); if (i >= 0) this.mirror.disp.splice(i, 1); }
  }
  // 引いたカードを、実際の手札と同じ位置に差し込む
  arriveAt(m, id) {
    if (!this.mirror.active || this.mirror.disp.includes(id)) return;
    const st = m.sub?.hands?.[this.ctx.me] || [];
    let i = st.indexOf(id);
    if (i < 0) i = this.mirror.disp.length;
    this.mirror.disp.splice(Math.min(i, this.mirror.disp.length), 0, id);
  }
  async rollDice(face) {
    const box = this.el.dice;
    box.className = 'om-dice on';
    for (let i = 0; i < 14; i++) {
      const f = i === 13 ? face : Math.floor(Math.random() * 6);
      box.innerHTML = `<div class="om-die ${DICE[f].k ? '' : 'miss'}">${DICE[f].label}</div>`;
      sfx.tick();
      await this.ctx.scene.wait(60 + i * 14);
    }
    box.classList.add('land');
    await this.ctx.scene.wait(900);
  }
  flyPair(uid, rank) {
    const sc = this.ctx.scene;
    for (let j = 0; j < 2; j++) {
      const mesh = sc.makeCard(`${KEY}:${rank}`, cardCanvas(KEY, rank), 0.16);
      const to = this.pairG.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.02, (Math.random() - 0.5) * 0.16));
      sc.flyCard(mesh, uid, to, Math.random() * 6, 520).then(() => { sc.scene.remove(mesh); });
    }
    setTimeout(() => { if (this.pairG.children.length < (this.ctx.getMatch()?.sub?.pairs?.length || 0) * 2) this.addPairMesh(rank); }, 540);
  }

  dispose() {
    clearInterval(this._cpuAim); clearTimeout(this._aimT);
    this.ctx.hud.innerHTML = '';
    this.myEls.clear(); this.tgEls.clear();
  }
}
