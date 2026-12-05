// 手札の「見た目」を演出と同期させるための小さな仕組み
//  - 演出が始まる前に、今見えている手札を固定（hold）
//  - 配る・引く演出でカードが届いた瞬間に1枚ずつ追加（arrive）
//  - 出した瞬間・奪われた瞬間に取り除く（leave）
//  - 演出がすべて終わったら状態どおりに戻す（release）
// 手札の中身は文字列（同じ値の重複OK）でも、一意なIDでも使える。

const countOf = (arr) => { const c = new Map(); for (const x of arr) c.set(x, (c.get(x) || 0) + 1); return c; };

export class HandMirror {
  constructor() { this.disp = null; this.shown = []; this.pre = []; }
  get active() { return !!this.disp; }
  // 今見えている手札で固定（すでに固定中なら何もしない）
  hold(list = this.shown) { if (!this.disp) this.disp = list.slice(); }
  // 表示に使う手札
  view(stateList) {
    const v = this.disp ? this.disp.slice() : (stateList || []).slice();
    this.shown = v;
    return v;
  }
  // 状態にあって表示にないカードを n 枚追加。prefer を指定するとそれを優先
  arrive(stateList, n = 1, prefer = null) {
    if (!this.disp) return;
    for (let k = 0; k < n; k++) {
      if (prefer != null && prefer.length) {
        const x = prefer.shift();
        this.disp.push(x); continue;
      }
      const have = countOf(this.disp);
      const miss = (stateList || []).find((x) => { const c = have.get(x) || 0; if (c > 0) { have.set(x, c - 1); return false; } return true; });
      if (miss === undefined) return;
      this.disp.push(miss);
    }
  }
  // 1枚取り除く（固定していなければ、今の表示で固定してから）
  leave(item) {
    this.hold();
    const i = this.disp.indexOf(item);
    if (i >= 0) this.disp.splice(i, 1);
  }
  // 状態にないカードを全部取り除く（出したカード・奪われたカードの反映）
  dropMissing(stateList) {
    if (!this.disp) return;
    const have = countOf(stateList || []);
    this.disp = this.disp.filter((x) => { const c = have.get(x) || 0; if (c > 0) { have.set(x, c - 1); return true; } return false; });
  }
  // 自分の操作で出したカード：押した瞬間に消し、後で届くイベントでは二重に消さない
  leaveNow(item) { this.leave(item); this.pre.push(item); }
  // イベントで手札から出ていったカード（自分で押した分は消し済みなのでスキップ）
  leaveByEvent(item) {
    const i = this.pre.indexOf(item);
    if (i >= 0) { this.pre.splice(i, 1); return; }
    this.leave(item);
  }
  release() { this.disp = null; this.pre = []; }
}
