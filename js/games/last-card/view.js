// LAST CARD : 表示（山札・場札・色リング・手札・LAST CARD! ボタン）
import * as THREE from 'three';
import { CARD_DEFS, ALL_COLORS, colorsFor, COLOR_NAME, COLOR_HEX, COLOR_INK, cardPoint, img, colorOf, valueOf, isWild, cardName, canPlayFirst, validPlay, topCard, vlabel } from './rules.js';
import { preloadCards, cardCanvas, cardURL } from '../../card-art.js';
import { TABLE_Y } from '../../scene/scene.js';
import { sfx } from '../../audio.js';
import { makeHandCard, layoutFan } from '../../hand-ui.js';
import { HandMirror } from '../../hand-sync.js';

const KEY = 'last-card';
const VORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'rev', 'd2', 'wild', 'wd4'];
const sortKey = (id) => (colorOf(id) ? ALL_COLORS.indexOf(colorOf(id)) : 4) * 100 + VORDER.indexOf(valueOf(id));

export async function createView(ctx) {
  const v = new LastCardView(ctx);
  await v.init();
  return v;
}

class LastCardView {
  constructor(ctx) {
    this.ctx = ctx;
    this.handEls = new Map();
    this.handLimit = Infinity;
    this.mirror = new HandMirror();
    this.inputOn = false;
    this.lastM = null;
    this.sel = [];
  }

  async init() {
    await preloadCards(KEY, CARD_DEFS);
    const sc = this.ctx.scene;
    sc.closeUp = true; // スマホでは場のカードが見えるようテーブルに寄る
    sc.setBackCanvas(cardCanvas(KEY, 'back'));
    // 山札
    const g = new THREE.Group(); g.position.set(-0.3, TABLE_Y, 0.02);
    this.deckBody = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, 0.3), new THREE.MeshLambertMaterial({ color: 0x3a1410, flatShading: true }));
    this.deckTop = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3), new THREE.MeshLambertMaterial({ map: sc.texFor('__back', cardCanvas(KEY, 'back')) }));
    this.deckTop.rotation.x = -Math.PI / 2;
    g.add(this.deckBody, this.deckTop);
    sc.props.add(g); this.deckG = g;
    sc.deckPos = g.position.clone().add(new THREE.Vector3(0, 0.03, 0)); // 配る・引くカードは山札から
    // 場札と色リング
    this.pile = sc.makeCard(`${KEY}:back`, cardCanvas(KEY, 'back'), 0.3);
    this.pile.rotation.set(-Math.PI / 2, 0, 0.08); this.pile.position.set(0.16, TABLE_Y + 0.006, 0.02); this.pile.visible = false;
    sc.scene.add(this.pile);
    this.under = sc.makeCard(`${KEY}:back`, cardCanvas(KEY, 'back'), 0.3);
    this.under.rotation.set(-Math.PI / 2, 0, -0.22); this.under.position.set(0.15, TABLE_Y + 0.003, 0.03); this.under.visible = false;
    sc.scene.add(this.under);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.set(0.16, TABLE_Y + 0.004, 0.02); this.ring.visible = false;
    sc.scene.add(this.ring);
    this.setDeck(30);
    this.buildHud();
    this._spin = setInterval(() => { if (this.ring.visible) this.ring.rotation.z += 0.03 * (this.lastM?.sub?.dir || 1); }, 40);
  }

  setDeck(n) {
    const h = Math.max(0.004, n * 0.004);
    this.deckBody.scale.y = h; this.deckBody.position.y = h / 2;
    this.deckTop.position.y = h + 0.001;
    this.deckG.visible = n > 0;
  }
  setPile(cards, color) {
    const tex = (id) => this.ctx.scene.texFor(`${KEY}:${img(id)}`, cardCanvas(KEY, img(id)));
    const top = cards[cards.length - 1], under = cards[cards.length - 2];
    this.pile.visible = !!top; this.under.visible = !!under;
    if (top) { this.pile.material.map = tex(top); this.pile.material.needsUpdate = true; }
    if (under) { this.under.material.map = tex(under); this.under.material.needsUpdate = true; }
    this.ring.visible = !!color;
    if (color) this.ring.material.color.set(COLOR_HEX[color]);
  }

  // ---------- HUD ----------
  buildHud() {
    const h = this.ctx.hud;
    h.innerHTML = `
      <div class="rd-top lc-top" id="lcTop"></div>
      <div class="cc-turn" id="lcTurn"></div>
      <div class="cc-badges" id="lcBadges"></div>
      <div class="rd-act lc-act" id="lcAct"></div>
      <button class="lc-say" id="lcSay">LAST CARD!</button>
      <div class="hand-fan" id="lcHand"></div>
      <div class="lc-score" id="lcScore"></div>`;
    this.el = Object.fromEntries(['Top', 'Turn', 'Badges', 'Act', 'Say', 'Hand', 'Score'].map((k) => [k.toLowerCase(), h.querySelector('#lc' + k)]));
    this.el.say.onclick = () => {
      const m = this.ctx.getMatch(), me = this.ctx.me;
      if (!m?.sub?.hands?.[me]?.length || m.phase !== 'round') return;
      this._said = true; this.renderSay(m);
      sfx.click?.();
      this.ctx.send({ type: 'declare' }, { quiet: true });
    };
  }

  renderTop(m) {
    const s = m.sub; if (!s?.deck) return;
    const c = s.color;
    this.el.top.innerHTML = `<span class="k">場の色</span><span class="lc-chip" style="background:${COLOR_HEX[c] || '#444'};color:${COLOR_INK[c] || '#fff'}">${COLOR_NAME[c] || '—'}</span>`
      + `<span class="k">山札</span><b>${s.deck.length}</b>`
      + (s.pend ? `<span class="lc-pend">ドロー +${s.pend}</span>` : '')
      + `<span class="k">${s.dir > 0 ? '⟳ 時計回り' : '⟲ 逆回り'}</span>`
      + (m.opts?.burst ? `<span class="k lc-bl">バースト ${m.opts.burstN ?? 12}枚</span>` : '');
    this.setDeck(s.deck.length);
    this.setPile(s.discard, c);
  }

  showTurn(m) {
    const s = m.sub, uid = m.phase === 'round' ? s?.turn?.uid : null;
    for (const u of m.seats) this.ctx.scene.setSeatStatus(u, { active: u === uid });
    if (!uid) { this.el.turn.textContent = ''; this.el.badges.innerHTML = ''; return; }
    const mine = uid === this.ctx.me;
    this.el.turn.className = 'cc-turn' + (mine ? ' mine' : '');
    let t;
    if (mine) t = s.drawn ? '▶ 引いたカードを出す？' : s.pend ? `▶ ドロー +${s.pend}！ 重ねるか、全部引くか` : '▶ あなたの番：カードを出すか、1枚引く';
    else t = `${this.ctx.name(uid)} の番`;
    this.el.turn.textContent = t;
    const b = [];
    for (const u of m.seats) if (m.alive[u] && s.hands[u]?.length === 1) b.push(`<span class="bdg r">${this.ctx.name(u)}：残り1枚</span>`);
    const lim = m.opts?.burst ? (m.opts.burstN ?? 12) : 0;
    if (lim) for (const u of m.seats) if (m.alive[u] && (s.hands[u]?.length || 0) >= lim - 2) b.push(`<span class="bdg r">${this.ctx.name(u)}：バーストまであと${lim - s.hands[u].length}枚</span>`);
    this.el.badges.innerHTML = b.join('');
  }

  renderSay(m) {
    const me = this.ctx.me, s = m?.sub;
    const show = m?.phase === 'round' && s?.hands?.[me]?.length && m.alive[me];
    this.el.say.style.display = show ? '' : 'none';
    const armed = this._said || !!s?.declared?.[me];
    this.el.say.classList.toggle('armed', !!armed);
    this.el.say.textContent = armed ? 'LAST CARD! 宣言済み' : 'LAST CARD!';
  }

  // ---------- 手札 ----------
  multi() { return (this.lastM?.opts?.multi ?? 'off') !== 'off'; }
  limit() { const v = this.lastM?.opts?.multi ?? 'off'; return v === 'on' ? 99 : v === 'two' ? 2 : 1; }
  // 選択中のカードに足せるか：同じ数字・記号で、上限内で、どれか1枚が場に出せる
  canAdd(m, id) {
    const sel = this.sel;
    if (!sel.length || sel.includes(id) || sel.length >= this.limit()) return false;
    if (valueOf(sel[0]) !== valueOf(id)) return false;
    return [...sel, id].some((x) => canPlayFirst(m.sub, x));
  }
  // 送る順番：最後に選んだカードが一番上。1枚目は場に出せるカードにする
  orderCards(m, cards) {
    if (validPlay(m, cards)) return cards;
    const i = cards.findIndex((x, k) => k < cards.length - 1 && canPlayFirst(m.sub, x));
    const j = i >= 0 ? i : cards.findIndex((x) => canPlayFirst(m.sub, x));
    if (j < 0) return cards;
    const c = cards.slice(); const [x] = c.splice(j, 1); c.unshift(x);
    return c;
  }

  // 選択中のカードに追加できるか（まとめ出し用）
  selectable(m, id) {
    const s = m.sub;
    if (s.drawn) return id === s.drawn && canPlayFirst(s, id);
    if (!this.sel.length) return canPlayFirst(s, id);
    if (this.sel.includes(id)) return true;
    return this.canAdd(m, id) || canPlayFirst(s, id);
  }

  renderHand(m) {
    const me = this.ctx.me, s = m?.sub;
    const hand = me && s?.hands && m.alive[me] ? (s.hands[me] || []) : null;
    const box = this.el.hand;
    if (!hand) { box.style.display = 'none'; return; }
    box.style.display = '';
    const myAct = this.inputOn && m.phase === 'round' && s.turn?.uid === me && !this.mirror.active;
    if (!myAct) this.sel = [];
    this.sel = this.sel.filter((id) => hand.includes(id));
    box.classList.toggle('lc-myturn', !!myAct); // 自分の番は出せないカードを暗くする
    const shown = this.mirror.view(hand).sort((a, b) => sortKey(a) - sortKey(b));
    const keep = new Set(); let prev = null;
    for (const id of shown) {
      keep.add(id);
      let b = this.handEls.get(id);
      if (!b) {
        const d = CARD_DEFS[img(id)];
        b = makeHandCard({ img: cardURL(KEY, img(id)), label: d.label, tip: `【${cardName(id)}】${d.desc || ''}`, onPlay: (x) => this.onCard(x), direct: () => this.multi() && this.inputOn });
        b.classList.add('new'); setTimeout(() => b.classList.remove('new'), 300);
        this.handEls.set(id, b);
      }
      b.dataset.id = id;
      const ok = myAct && this.selectable(m, id);
      b.classList.toggle('playable', ok); b.classList.toggle('locked', !ok);
      b.classList.toggle('lc-sel', this.sel.includes(id));
      b.classList.toggle('lc-drawn', s.drawn === id);
      const want = prev ? prev.nextSibling : box.firstChild;
      if (want !== b) box.insertBefore(b, want);
      prev = b;
    }
    for (const [id, b] of this.handEls) if (!keep.has(id)) { b.remove(); this.handEls.delete(id); }
    layoutFan(box);
  }

  async onCard(btn) {
    const m = this.lastM, me = this.ctx.me, s = m?.sub;
    if (!this.inputOn || !s?.turn || s.turn.uid !== me) return;
    const id = btn.dataset.id;
    if (!this.selectable(m, id)) return;
    if (this.multi() && !s.drawn) {
      // まとめ出し：タップで選択 → 「出す」ボタン
      const i = this.sel.indexOf(id);
      if (i >= 0) this.sel.splice(i, 1);
      else if (this.canAdd(m, id)) this.sel.push(id);
      else this.sel = [id];
      if (this.sel.length && !this.sel.some((x) => canPlayFirst(s, x))) this.sel = [];
      sfx.click?.();
      this.renderHand(m); this.renderAct(m);
      return;
    }
    return this.playCards([id]);
  }

  async playCards(cards) {
    const m = this.lastM;
    if (!this.inputOn) return;
    // 並び順：最後に選んだカードが一番上。出せない順なら入れ替える
    cards = this.orderCards(m, cards);
    if (!validPlay(m, cards) && !(m.sub.drawn && cards[0] === m.sub.drawn)) return;
    let color = null;
    if (isWild(cards[cards.length - 1])) {
      color = await this.ctx.choose('色を指定', colorsFor(m).map((c) => ({ value: c, label: `${COLOR_NAME[c]}`, color: COLOR_HEX[c], ink: COLOR_INK[c] })));
      if (!color) return;
    }
    if (!this.inputOn) return;
    this.inputOn = false; this.sel = [];
    for (const c of cards) { this.mirror.leaveNow(c); const el = this.handEls.get(c); if (el) { this.handEls.delete(c); el.classList.add('leaving'); setTimeout(() => el.remove(), 320); } }
    this.renderAct(m);
    this.ctx.send({ type: 'play', cards, color });
  }

  renderAct(m) {
    const s = m?.sub, me = this.ctx.me, box = this.el.act;
    const myAct = this.inputOn && m?.phase === 'round' && s?.turn?.uid === me;
    if (!myAct) { box.innerHTML = ''; return; }
    if (s.drawn) {
      const can = canPlayFirst(s, s.drawn);
      box.innerHTML = `<div class="lc-drawn-box"><img src="${cardURL(KEY, img(s.drawn))}"><div>引いたカード${can ? '（出せます）' : ''}</div>
        ${can ? '<button class="btn" id="lcPlayDrawn">出す</button>' : ''}<button class="btn" id="lcKeep">パス（ターン終了）</button></div>`;
      const pb = box.querySelector('#lcPlayDrawn');
      if (pb) pb.onclick = () => this.playCards([s.drawn]);
      box.querySelector('#lcKeep').onclick = () => { if (!this.inputOn) return; this.inputOn = false; box.innerHTML = ''; this.renderHand(m); this.ctx.send({ type: 'keep' }); };
      return;
    }
    const sel = this.sel;
    const playBtn = this.multi() ? `<button class="btn lc-play" id="lcPlay" ${sel.length ? '' : 'disabled'}>${sel.length ? `出す（${sel.length}枚）` : 'カードを選んで出す'}</button>` : '';
    box.innerHTML = `${playBtn}<button class="btn rd-draw" id="lcDraw">${s.pend ? `+${s.pend}枚 引いてターン終了` : '1枚引く'}</button>`;
    const pb = box.querySelector('#lcPlay');
    if (pb) pb.onclick = () => { if (this.sel.length) this.playCards(this.sel.slice()); };
    box.querySelector('#lcDraw').onclick = () => { if (!this.inputOn) return; this.inputOn = false; this.sel = []; box.innerHTML = ''; this.renderHand(m); this.ctx.send({ type: 'draw' }); };
  }

  // ---------- 同期 ----------
  onQueue(evs, m) {
    if (evs.some((e) => e.t === 'lc_setup')) this.mirror.disp = [];
    else this.mirror.hold();
    this.renderHand(m);
  }
  setInput(on, m) {
    this.inputOn = on; this.lastM = m;
    this.renderHand(m); this.renderAct(m); this.renderSay(m);
  }
  sync(m) {
    this.lastM = m;
    const s = m.sub; if (!s?.deck) return;
    if (!s.declared?.[this.ctx.me]) this._said = false;
    this.mirror.release();
    for (const u of m.seats) this.ctx.scene.setHandCount(u, m.alive[u] ? (s.hands[u] || []).length : 0);
    this.renderTop(m); this.showTurn(m); this.renderHand(m); this.renderAct(m); this.renderSay(m);
  }

  // ---------- 演出 ----------
  async animate(ev, m) {
    const sc = this.ctx.scene, name = this.ctx.name, me = this.ctx.me;
    this.lastM = m;
    switch (ev.t) {
      case 'lc_setup': {
        this.el.score.classList.remove('on');
        this.setPile([], null); this.setDeck(ev.deck + 1);
        for (const u of m.seats) sc.setHandCount(u, 0);
        this.mirror.disp = []; this.renderHand(m); this._said = false;
        await this.ctx.banner('LAST CARD', `手札 ${ev.hand}枚 ／ スタート：${name(ev.start)}`, 1600);
        let deckN = ev.deck + 1 + ev.hand * ev.players.length; this.setDeck(deckN);
        await sc.dealCards(ev.players, ev.hand, (u, k) => {
          sc.setHandCount(u, k); this.setDeck(--deckN);
          if (u === me) { this.mirror.arrive(m.sub?.hands?.[me]); this.renderHand(m); }
        });
        { // 山札の一番上をめくって場に出す
          const mesh = sc.makeCard(`${KEY}:${img(ev.first)}`, cardCanvas(KEY, img(ev.first)), 0.3);
          const from = this.deckG.position.clone().add(new THREE.Vector3(0, 0.1, 0)), to = this.pile.position.clone();
          mesh.position.copy(from); sc.scene.add(mesh);
          await sc.tween(450, (t) => { mesh.position.lerpVectors(from, to, t); mesh.position.y += Math.sin(t * Math.PI) * 0.15; mesh.rotation.set(-Math.PI / 2 - Math.PI * (1 - t), 0, 0.08 * t); });
          sc.scene.remove(mesh); this.setDeck(ev.deck);
        }
        sfx.card(); this.setPile([ev.first], colorOf(ev.first));
        this.ctx.popText(`最初の場札：${cardName(ev.first)}`);
        await sc.wait(600);
        return;
      }
      case 'lc_turn': this.showTurn({ ...m, sub: { ...m.sub, turn: { uid: ev.uid }, pend: ev.pend, drawn: null } }); if (ev.uid === me) sfx.tick(); await sc.wait(150); return;
      case 'lc_play': {
        sc.setHandCount(ev.uid, ev.left);
        if (ev.uid === me) { for (const c of ev.cards) this.mirror.leaveByEvent(c); this.renderHand(m); }
        const pos = this.pile.position.clone().add(new THREE.Vector3(0, 0.01, 0));
        for (let i = 0; i < ev.cards.length; i++) {
          const id = ev.cards[i];
          const mesh = sc.makeCard(`${KEY}:${img(id)}`, cardCanvas(KEY, img(id)), 0.3);
          sfx.card();
          await sc.flyCard(mesh, ev.uid, pos, 0.08, 380); sc.scene.remove(mesh);
          const upto = m.sub?.discard ? m.sub.discard.slice(0, m.sub.discard.lastIndexOf(id) + 1) : [id];
          this.setPile(upto.length ? upto : [id], i === ev.cards.length - 1 ? ev.color : colorOf(id) || ev.color);
        }
        if (isWild(ev.cards[ev.cards.length - 1])) { this.ctx.popText(`色は ${COLOR_NAME[ev.color]}！`, ev.color === 'g' ? 'g' : ev.color === 'b' ? 'b' : 'r'); await sc.wait(500); }
        else if (ev.cards.length > 1) { this.ctx.popText(`${vlabel(valueOf(ev.cards[0]))} ×2 まとめ出し！`); await sc.wait(400); }
        return;
      }
      case 'lc_last': sfx.special(); this.ctx.banner(`${name(ev.uid)}「LAST CARD!」`, '残り1枚', 1100, 'blue'); await sc.wait(1100); return;
      case 'lc_pend': this.ctx.popText(`ドロー +${ev.pend}`, 'r'); sfx.bust(); await sc.wait(500); return;
      case 'lc_skip': this.ctx.popText(ev.n > 1 ? 'SKIP ×2 — 2人飛ばし' : 'SKIP！', 'b'); await sc.wait(500); return;
      case 'lc_rev': this.ctx.popText(ev.n > 1 ? 'REVERSE ×2 — 元通り' : 'REVERSE！ 順番が逆に', 'b'); await sc.wait(500); return;
      case 'lc_draw': {
        if (ev.reason === 'forgot') { sfx.bust(); this.ctx.banner(`${name(ev.uid)} 宣言忘れ！`, 'LAST CARD! を言わなかったので 3枚ドロー', 1300, 'red'); await sc.wait(900); }
        else if (ev.reason === 'symbol') { sfx.bust(); this.ctx.banner(`${name(ev.uid)} は上がれない`, '最後が記号カード — 2枚ドロー', 1300, 'red'); await sc.wait(900); }
        else if (ev.reason === 'pend') this.ctx.popText(`${name(ev.uid)} は ${ev.n}枚ドロー…`, 'r');
        // 1枚ずつ山札から飛んできて、届いた瞬間に手札が増える
        let cnt = ev.left - ev.n, deckN = ev.deck + ev.n;
        if (ev.n) await sc.drawCards(ev.uid, ev.n, () => {
          sc.setHandCount(ev.uid, ++cnt); this.setDeck(Math.max(0, --deckN));
          if (ev.uid === me) { this.mirror.arrive(m.sub?.hands?.[me]); this.renderHand(m); }
        });
        this.setDeck(ev.deck); sc.setHandCount(ev.uid, ev.left);
        return;
      }
      case 'lc_drawn': return;
      case 'lc_pass': if (ev.uid !== me) this.ctx.popText(`${name(ev.uid)} はパス`); await sc.wait(300); return;
      case 'lc_burst': this.ctx.alarmNow(); await this.ctx.reveal({ img: cardURL(KEY, 'back'), text: `${name(ev.uid)} の手札が ${ev.n}枚 — バースト！`, ms: 1600, forced: true }); return;
      case 'lc_score': {
        // 残りの手札を公開して点数計算
        const box = this.el.score;
        box.innerHTML = `<div class="lc-sh">${name(ev.winner)} が1抜け！ — 残りの手札で点数計算</div>`
          + ev.rows.map((r) => `<div class="lc-sr ${ev.losers.includes(r.uid) ? 'lose' : ''}" data-u="${r.uid}"><div class="lc-sn">${name(r.uid)}</div>
            <div class="lc-sc">${r.cards.map((c) => `<span class="lc-pc"><img src="${cardURL(KEY, img(c))}"><i>${cardPoint(c)}</i></span>`).join('')}</div>
            <div class="lc-sp"><b>0</b>点 <small>${r.n}枚</small></div></div>`).join('')
          + '<div class="lc-sf"></div>';
        box.classList.add('on');
        sfx.special();
        for (const r of ev.rows) { // 1人ずつ点数を数え上げる
          const row = box.querySelector(`.lc-sr[data-u="${r.uid}"]`), b = row.querySelector('b');
          row.classList.add('open');
          let acc = 0;
          for (const [k, c] of r.cards.entries()) {
            acc += cardPoint(c); b.textContent = acc;
            row.querySelectorAll('.lc-pc')[k]?.classList.add('cnt');
            sfx.tick(); await sc.wait(Math.max(40, 260 - r.cards.length * 12));
          }
          await sc.wait(250);
        }
        box.querySelector('.lc-sf').textContent = ev.losers.length > 1 ? `同点・同枚数 — ${ev.losers.map(name).join('、')} 全員が敗者` : `最高点：${name(ev.losers[0])}`;
        box.querySelectorAll('.lc-sr.lose').forEach((x) => x.classList.add('flag'));
        sfx.bust();
        await sc.wait(1800);
        return;
      }
      case 'lc_out': sfx.special(); await this.ctx.banner(`${name(ev.uid)} 勝ち抜け`, `${ev.rank}抜け`, 1400); return;
      case 'lc_end': this.ctx.popText(`${name(ev.uid)} の手札が残った…`, 'r'); await sc.wait(600); return;
    }
  }

  onPenalty() { this.el.score.classList.remove('on'); }
  dispose() {
    clearInterval(this._spin);
    const sc = this.ctx.scene;
    sc.closeUp = false;
    sc.scene.remove(this.pile); sc.scene.remove(this.under); sc.scene.remove(this.ring);
    this.ctx.hud.innerHTML = '';
    this.handEls.clear();
  }
}
