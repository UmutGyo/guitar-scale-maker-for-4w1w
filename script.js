"use strict";
const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const OPEN = [64,59,55,50,45,40];            // E4 B3 G3 D3 A2 E2
const INLAY = [3,5,7,9,12,15,17,19,21], NF = 22;
const COLORS = [["#FF2A2A","Parlak Kırmızı"],["#881337","Koyu Bordo"],["#FF7A00","Canlı Turuncu"],["#FFE600","Parlak Sarı"],["#A16207","Hardal / Kahve"],["#84CC16","Fıstık Yeşili"],["#059669","Koyu Zümrüt"],["#00E5FF","Neon Turkuaz"],["#2563EB","Kobalt Mavi"],["#6D28D9","Koyu Mor"],["#D946EF","Eflatun"],["#FF007F","Fuşya"],["#94A3B8","Gümüş Gri"],["#FFFFFF","Beyaz"]];
const MODES = [["split","Yarım Boya"],["mix","Karışım"],["overwrite","Üstüne Yaz"],["ring","Halka"]];
const $ = s => document.querySelector(s);
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- renk yardımcıları ---------- */
const rgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
const hex = a => "#" + a.map(v => Math.round(v).toString(16).padStart(2,"0")).join("");
const lum = h => { const [r,g,b] = rgb(h); return .299*r + .587*g + .114*b; };
const textOn = (...c) => c.reduce((a,h) => a + lum(h), 0) / c.length > 155 ? "#111" : "#fff";
function mixColors(c1, c2) {
  const [r,g,b] = rgb(c1).map((v,i) => (v + rgb(c2)[i]) >> 1);
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b), d = mx - mn;
  if (!d) return hex([r,g,b]);                                // gri: canlandırma yok
  let h = mx === r ? ((g-b)/d + 6) % 6 : mx === g ? (b-r)/d + 2 : (r-g)/d + 4;
  const s = Math.min(1, d/mx*1.12), v = Math.min(255, mx*1.15);
  const f = n => { const k = (n + h) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4-k, 1))); };
  return hex([f(5), f(3), f(1)]);
}
const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
const noteName = (m, oct) => NOTES[m % 12] + (oct ? Math.floor(m/12) - 1 : "");

/* ---------- tahta verisi + geri al ---------- */
class Board {
  constructor() { this.notes = {}; this.rings = {}; this.brackets = []; this.diags = []; this.sel = new Set(); this.dsel = new Set(); this.rec = null; this.undoS = []; this.redoS = []; }
  snap() { return clone({ n: this.notes, r: this.rings, b: this.brackets, d: this.diags }); }
  save() { this.undoS.push(this.snap()); if (this.undoS.length > 50) this.undoS.shift(); this.redoS = []; }
  restore(s) { this.notes = s.n; this.rings = s.r; this.brackets = s.b || []; this.diags = s.d || []; }
  undo() { if (this.undoS.length) { this.redoS.push(this.snap()); this.restore(this.undoS.pop()); } }
  redo() { if (this.redoS.length) { this.undoS.push(this.snap()); this.restore(this.redoS.pop()); } }
  has() { return Object.keys(this.notes).length + Object.keys(this.rings).length + this.brackets.length + this.diags.length > 0; }
  data() { return clone({ notes: this.notes, rings: this.rings, brackets: this.brackets, diags: this.diags }); }
  set(d, push) { if (push) this.save(); this.notes = clone(d.notes || {}); this.rings = clone(d.rings || {}); this.brackets = clone(d.brackets || []); this.diags = clone(d.diags || []); this.sel.clear(); this.dsel.clear(); this.rec = null; }
  clear() { if (this.has()) { this.save(); this.notes = {}; this.rings = {}; this.brackets = []; this.diags = []; this.dsel.clear(); } this.rec = null; }
}
// Hücreye boyama moduna göre renk uygular: değer = [sol, sağ]
function applyColor(target, key, col, mode) {
  if (!target[key] || mode === "overwrite" || mode === "ring") { target[key] = [col, col]; return; }
  const [l, r] = target[key];
  if (mode === "split") target[key] = [l, col];
  else { const base = l === r ? l : mixColors(l, r); const m = base !== col ? mixColors(base, col) : col; target[key] = [m, m]; }
}

/* ---------- uygulama durumu ---------- */
const S = { color: "#FF2A2A", mode: "split", eraser: false, oct: true, hover: null,
  scales: [], current: null, cmp: null,
  shift: { off: -1, col: "#00E5FF", chg: true, keep: false } };
const B = new Board(), C = new Board();
const cvMain = $("#fb"), cvCmp = $("#fb2");

/* ---------- çizim ---------- */
/* ---------- mod parantezleri ---------- */
const BR_ROW = 32, measure = document.createElement("canvas").getContext("2d");
// Parantezlerin yerini hesaplar; çakışanlar otomatik olarak alt sıraya iner
function bracketLayout(list, w) {
  const x0 = 66, colW = (w - x0 - 16) / (NF + 1), rows = [];
  measure.font = `700 13px "Segoe UI",system-ui,sans-serif`;
  const items = [...list].sort((a, b) => a.from - b.from || a.to - b.to).map(p => {
    let x1 = x0 + (p.from+.5)*colW, x2 = x0 + (p.to+.5)*colW;
    if (p.from === p.to) { x1 -= colW*.4; x2 += colW*.4; }
    else { x1 += list.some(q => q !== p && q.to === p.from) ? 3 : 0; x2 -= list.some(q => q !== p && q.from === p.to) ? 3 : 0; }   // ortak perdede uçlar değmesin
    const tw = measure.measureText(p.label).width;
    const tx = Math.max(tw/2 + 3, Math.min(w - tw/2 - 3, (x1 + x2) / 2));
    let row = rows.findIndex(r => r.every(o => !(p.from < o.p.to && o.p.from < p.to) && !(p.from === o.p.from && p.to === o.p.to)
      && (tx + tw/2 + 4 < o.tx - o.tw/2 || o.tx + o.tw/2 + 4 < tx - tw/2)));
    if (row < 0) row = rows.push([]) - 1;
    const it = { p, x1, x2, tx, tw, row }; rows[row].push(it); return it;
  });
  return { items, h: rows.length ? rows.length * BR_ROW + 4 : 0 };
}
function drawBrackets(g, items, top) {
  g.lineCap = "round"; g.lineJoin = "round"; g.font = `700 13px "Segoe UI",system-ui,sans-serif`;
  items.forEach(({ p, x1, x2, tx, row }) => {
    const y = top + row*BR_ROW, mid = (x1+x2)/2, k = Math.min(8, (x2-x1)/4), d = 12;
    g.strokeStyle = g.fillStyle = p.color; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x1, y);
    g.quadraticCurveTo(x1, y+d/2, x1+k, y+d/2); g.lineTo(mid-k, y+d/2);
    g.quadraticCurveTo(mid, y+d/2, mid, y+d); g.quadraticCurveTo(mid, y+d/2, mid+k, y+d/2);
    g.lineTo(x2-k, y+d/2); g.quadraticCurveTo(x2, y+d/2, x2, y); g.stroke();
    g.fillText(p.label, tx, y+d+10);
  });
}

const modNo = p => { const x = /\bmod\s*(\d+)/i.exec(p.label || ""); return x ? +x[1] : null; };
function visibleBr(board) {
  const all = board.brackets || [];
  if (board.sel && ![...board.sel].some(n => all.some(p => modNo(p) === n))) board.sel.clear();
  if (board.sel?.size) return all.filter(p => board.sel.has(modNo(p)));
  return board.dsel?.size ? [] : all;                        // yalnız Diagonal seçiliyse parantezler gizli
}
// Diagonal filtresi: seçili Diagonal'lerin notaları (silinmiş numaralar seçimden düşer)
function diagKeys(board) {
  const all = board.diags || [];
  board.dsel?.forEach(n => { if (!all.some(d => d.n === n)) board.dsel.delete(n); });
  return new Set(all.filter(d => board.dsel?.has(d.n)).flatMap(d => d.cells));
}
// Ardışık Diagonal notaları arasına, dairelere değmeyen küçük oklar
function drawArrows(g, paths, m) {
  const gap = m.r*.82 + 3.5;                                  // daire + çerçeve payı
  g.strokeStyle = g.fillStyle = T.fg; g.lineWidth = 2; g.lineCap = "round";
  paths.forEach(cells => cells.slice(1).forEach((key, i) => {
    const [a, b] = [cells[i], key].map(k => center(...k.split(",").map(Number), m));
    const len = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x)/len, uy = (b.y - a.y)/len;
    const free = len - 2*gap, head = Math.max(4, Math.min(7, free));
    const x1 = a.x + ux*gap, y1 = a.y + uy*gap, x2 = b.x - ux*gap, y2 = b.y - uy*gap;
    const bx = x2 - ux*head, by = y2 - uy*head;
    if (free > head) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(bx, by); g.stroke(); }
    g.beginPath(); g.moveTo(x2, y2); g.lineTo(bx - uy*head*.6, by + ux*head*.6); g.lineTo(bx + uy*head*.6, by - ux*head*.6); g.fill();
  }));
}
const editing = () => !$("#brPanel").hidden && !document.body.classList.contains("focus-mode");

function metrics(w, h, brH = 0) {
  const left = 16, labelW = 50, headH = 34, top = 12;
  const x0 = left + labelW, colW = (w - x0 - 16) / (NF + 1);
  const rowH = Math.min((h - top - headH - 16 - brH) / 6, Math.max(38, colW * 1.15));
  const headTop = Math.max(top, (h - (headH + rowH*6 + brH)) / 2);
  return { left, labelW, headH, x0, colW, rowH, headTop, sTop: headTop + headH, r: Math.min(colW*.4, rowH*.37, 22) };
}
const center = (s, f, m) => ({ x: m.x0 + (f+.5)*m.colW, y: m.sTop + (s+.5)*m.rowH });

function draw(cv, board, hover, dpr = (devicePixelRatio || 1) * (window.UIZ || 1), size = null) {
  const w = size ? size.w : cv.clientWidth, shown = visibleBr(board), br = bracketLayout(shown, w);
  if (!size) cv.style.setProperty("--brh", br.h + "px");        // parantez varsa klavye alanı uzar
  const h = size ? size.h : cv.clientHeight;
  if (w < 200 || h < 100) return;                 // gizliyken (giriş ekranı) çizme
  cv.width = w*dpr; cv.height = h*dpr;
  const g = cv.getContext("2d"); g.scale(dpr, dpr);
  const m = metrics(w, h, br.h), r = m.r, font = (sz) => `700 ${sz}px "Segoe UI",system-ui,sans-serif`;
  g.fillStyle = T.inp; g.fillRect(0, 0, w, h);
  g.textAlign = "center"; g.textBaseline = "middle";

  g.font = font(13); g.fillStyle = T.fg;
  for (let f = 0; f <= NF; f++) g.fillText(f, m.x0 + (f+.5)*m.colW, m.headTop + m.headH/2);

  for (let f = 0; f <= NF+1; f++) {                          // perde çizgileri
    const x = m.x0 + f*m.colW;
    g.strokeStyle = f === 1 ? rgba(T.fg, .55) : rgba(T.fg, .2); g.lineWidth = f === 1 ? 2.4 : 1.3;
    g.beginPath(); g.moveTo(x, m.sTop + m.rowH*.25); g.lineTo(x, m.sTop + m.rowH*5.75); g.stroke();
  }
  for (let s = 0; s < 6; s++) {                              // teller + tel adları
    const y = m.sTop + (s+.5)*m.rowH;
    g.strokeStyle = rgba(T.fg, .38); g.lineWidth = 1.4 + s*.55;
    g.beginPath(); g.moveTo(m.x0, y); g.lineTo(m.x0 + (NF+1)*m.colW, y); g.stroke();
    g.font = font(13); g.fillStyle = T.fg; g.fillText(noteName(OPEN[s], true), m.left + (m.labelW-8)/2, y);
  }
  g.fillStyle = rgba(T.fg, .6);
  INLAY.forEach(f => { g.beginPath(); g.arc(m.x0 + (f+.5)*m.colW, m.sTop + 3*m.rowH, Math.min(r*.6, 11), 0, 7); g.fill(); });

  const dk = diagKeys(board), rec = board.rec;
  g.font = font(Math.max(9, Math.round(r*.7)));
  for (let s = 0; s < 6; s++) for (let f = 0; f <= NF; f++) {
    const key = s + "," + f, c = center(s, f, m), cell = board.notes[key], ring = board.rings[key];
    const hov = hover === key && board === B;
    // Kayıt sırasında her şey net; filtrede seçili mod veya Diagonal dışı soluk
    const inMod = board.sel?.size && shown.some(p => f >= p.from && f <= p.to);
    const mark = rec ? rec.includes(key) : dk.has(key);
    g.globalAlpha = !rec && (board.sel?.size || board.dsel?.size) && !inMod && !mark ? .15 : 1;
    const cr = mark ? r*.82 : r;                                // oklara yer açmak için biraz küçük
    const circle = () => { g.beginPath(); g.arc(c.x, c.y, cr, 0, Math.PI*2); };
    if (ring) { g.strokeStyle = ring; g.lineWidth = 2.5; g.beginPath(); g.arc(c.x, c.y, r+3.6, 0, 7); g.stroke(); }
    else if (hov && S.mode === "ring" && !S.eraser) {
      g.strokeStyle = S.color + "AA"; g.lineWidth = 2; g.setLineDash([4,3]);
      g.beginPath(); g.arc(c.x, c.y, r+3.6, 0, 7); g.stroke(); g.setLineDash([]);
    }
    let txt = T.fg, border = T.bd, bw = 1;
    if (cell) {
      const [l, rr] = cell;
      if (l === rr) { g.fillStyle = l; circle(); g.fill(); txt = textOn(l); border = l; }
      else {
        g.fillStyle = l; g.beginPath(); g.moveTo(c.x, c.y); g.arc(c.x, c.y, cr, Math.PI/2, Math.PI*1.5); g.fill();
        g.fillStyle = rr; g.beginPath(); g.moveTo(c.x, c.y); g.arc(c.x, c.y, cr, -Math.PI/2, Math.PI/2); g.fill();
        txt = textOn(l, rr); border = T.fg;
      }
      bw = 1.6;
    } else { g.fillStyle = hov ? T.sel : T.sec; circle(); g.fill(); }
    g.lineWidth = hov && (S.eraser || S.mode !== "ring") ? 2.2 : bw;
    g.strokeStyle = hov && (S.eraser || S.mode !== "ring") ? (S.eraser ? "#EF4444" : S.color) : border;
    circle(); g.stroke();
    g.fillStyle = txt; g.fillText(noteName(OPEN[s] + f, S.oct), c.x, c.y + 1);
    if (mark) {                                              // Diagonal notası: kalın çerçeve
      g.strokeStyle = T.fg; g.lineWidth = 3; g.beginPath(); g.arc(c.x, c.y, cr + 1.5, 0, 7); g.stroke();
      if (rec) {                                             // kayıt sırasında sıra numarası
        const bx = c.x + r*.8, by = c.y - r*.8;
        g.fillStyle = T.fg; g.beginPath(); g.arc(bx, by, Math.max(7, r*.42), 0, 7); g.fill();
        g.fillStyle = T.inp; g.fillText(rec.indexOf(key) + 1, bx, by + 1);
      }
    }
  }
  g.globalAlpha = 1;
  drawArrows(g, rec ? [rec] : (board.diags || []).filter(d => board.dsel?.has(d.n)).map(d => d.cells), m);
  const top = m.sTop + 6*m.rowH;
  drawBrackets(g, br.items, top);
  if (!size && board === B && editing()) br.items.forEach(({ p, x1, x2, row }) => [x1, x2].forEach(x => {   // tutamaçlar
    g.beginPath(); g.arc(x, top + row*BR_ROW + 1, 5, 0, 7); g.fillStyle = T.fg; g.fill(); g.lineWidth = 2; g.strokeStyle = p.color; g.stroke();
  }));
}
const redraw = () => { renderBrackets(); renderMods(); renderDiags(); draw(cvMain, B, S.hover); if (!$("#cmpBox").hidden) draw(cvCmp, C, null); };

/* ---------- fare ---------- */
function hit(e) {
  const rc = cvMain.getBoundingClientRect(), k = rc.width / (cvMain.clientWidth || rc.width) || 1;   // zoom düzeltmesi
  const m = metrics(cvMain.clientWidth, cvMain.clientHeight, bracketLayout(visibleBr(B), cvMain.clientWidth).h), x = (e.clientX - rc.left) / k, y = (e.clientY - rc.top) / k;
  for (let s = 0; s < 6; s++) for (let f = 0; f <= NF; f++) {
    const c = center(s, f, m);
    if ((x-c.x)**2 + (y-c.y)**2 <= (m.r*1.22)**2) return s + "," + f;
  }
  return null;
}
cvMain.addEventListener("mousemove", e => { const k = hit(e); if (k !== S.hover) { S.hover = k; redraw(); }
  const z = !k && grab(e); cvMain.style.cursor = k ? "pointer" : z ? (z.part === "move" ? "grab" : "ew-resize") : "default"; });
cvMain.addEventListener("mouseleave", () => { S.hover = null; redraw(); });
cvMain.addEventListener("contextmenu", e => e.preventDefault());
cvMain.addEventListener("mousedown", e => {
  const k = hit(e); if (!k) return;
  if (B.rec) {                                               // Diagonal seçimi: boyama yapılmaz
    const i = B.rec.indexOf(k);
    if (i >= 0) B.rec.splice(i, 1); else if (e.button === 0) B.rec.push(k);
    return redraw();
  }
  if (e.button === 2 || (e.button === 0 && S.eraser)) {
    if (e.button === 2 && S.mode === "ring" && !S.eraser && B.rings[k]) { B.save(); delete B.rings[k]; }
    else if (B.notes[k] || B.rings[k]) { B.save(); delete B.notes[k]; delete B.rings[k]; }
  } else if (e.button === 0) {
    B.save();
    if (S.mode === "ring") { if (B.rings[k] === S.color) delete B.rings[k]; else B.rings[k] = S.color; }
    else applyColor(B.notes, k, S.color, S.mode);
  }
  persist(); redraw();
});

/* ---------- parantez sürükleme (yalnızca parantez paneli açıkken) ---------- */
let drag = null;
function grab(e) {
  if (!editing()) return null;
  const rc = cvMain.getBoundingClientRect(), k = rc.width / (cvMain.clientWidth || rc.width) || 1;
  const x = (e.clientX - rc.left) / k, y = (e.clientY - rc.top) / k;
  const br = bracketLayout(visibleBr(B), cvMain.clientWidth), m = metrics(cvMain.clientWidth, cvMain.clientHeight, br.h);
  const tol = matchMedia("(pointer: coarse)").matches ? 18 : 9;
  let best = null;
  for (const it of br.items) {
    const y0 = m.sTop + 6*m.rowH + it.row*BR_ROW;
    if (y < y0 - 6 || y > y0 + BR_ROW - 1) continue;
    const t = Math.min(tol, Math.max(8, (it.x2 - it.x1) / 3)), d1 = Math.abs(x - it.x1), d2 = Math.abs(x - it.x2);
    const part = Math.min(d1, d2) <= t ? (d1 < d2 ? "from" : "to") : x > it.x1 && x < it.x2 ? "move" : null;
    if (!part) continue;
    const score = part === "move" ? 99 : Math.min(d1, d2);
    if (!best || score < best.score) best = { p: it.p, part, score, x, k, colW: m.colW };
  }
  return best;
}
cvMain.addEventListener("pointerdown", e => {
  const z = e.button === 0 && grab(e); if (!z) return;
  e.preventDefault(); cvMain.setPointerCapture(e.pointerId);
  drag = { ...z, start: e.clientX, from: z.p.from, to: z.p.to, saved: false };
});
cvMain.addEventListener("pointermove", e => {
  if (!drag) return;
  const d = Math.round((e.clientX - drag.start) / drag.k / drag.colW), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let { from, to } = drag;
  if (drag.part === "from") from = clamp(from + d, 0, to);
  else if (drag.part === "to") to = clamp(to + d, from, NF);
  else { const s = clamp(d, -from, NF - to); from += s; to += s; }
  if (from === drag.p.from && to === drag.p.to) return;
  if (!drag.saved) { B.save(); drag.saved = true; }
  drag.p.from = from; drag.p.to = to; redraw();
});
["pointerup", "pointercancel"].forEach(n => cvMain.addEventListener(n, () => { if (drag?.saved) persist(); drag = null; }));
// dokunmatik: yalnızca parantezin üstünden başlayınca sayfa kaymaz, başka yerden kaydırılabilir
cvMain.addEventListener("touchstart", e => { if (grab(e.touches[0])) e.preventDefault(); }, { passive: false });
cvMain.addEventListener("touchmove", e => { if (drag) e.preventDefault(); }, { passive: false });

/* ---------- araçlar ---------- */
function paintByName(map, clearPrev) {
  B.save();
  if (clearPrev) { B.notes = {}; B.rings = {}; B.brackets = []; B.diags = []; }
  OPEN.forEach((open, s) => { for (let f = 0; f <= NF; f++) {
    const col = map[NOTES[(open + f) % 12]];
    if (!col) continue;
    if (clearPrev) B.notes[s+","+f] = [col, col]; else applyColor(B.notes, s+","+f, col, S.mode);
  }});
}
function shiftNotes(off, newCol, keep) {
  if (!B.has()) return;
  B.save();
  const notes = keep ? clone(B.notes) : {}, rings = keep ? clone(B.rings) : {};
  for (const [k, v] of Object.entries(B.notes)) {
    const [s, f] = k.split(",").map(Number), t = f + off;
    if (t < 0 || t > NF) continue;
    const tk = s + "," + t;
    if (newCol) applyColor(notes, tk, newCol, S.mode);
    else if (notes[tk]) applyColor(notes, tk, v[0], S.mode); else notes[tk] = v.slice();
  }
  for (const [k, v] of Object.entries(B.rings)) {
    const [s, f] = k.split(",").map(Number), t = f + off;
    if (t >= 0 && t <= NF) rings[s + "," + t] = v;
  }
  B.notes = notes; B.rings = rings;
  if (!keep) B.diags = B.diags.map(d => ({ n: d.n, cells: d.cells.map(k => k.split(",").map(Number))
    .filter(([, f]) => f + off >= 0 && f + off <= NF).map(([s, f]) => s + "," + (f + off)) })).filter(d => d.cells.length);
  if (!keep) B.brackets = B.brackets.map(p => ({ ...p, from: p.from + off, to: p.to + off }))
    .filter(p => p.to >= 0 && p.from <= NF).map(p => ({ ...p, from: Math.max(0, p.from), to: Math.min(NF, p.to) }));
}

/* ---------- parantez paneli ---------- */
const BR_COLORS = ["#EF2B2B", "#2563EB", "#16A34A", "#FF8A00", "#C026D3"];   // 6. modda başa döner
let brSig = null;
function brChange(fn) { B.save(); fn(); persist(); redraw(); }
function renderBrackets() {
  const sig = JSON.stringify(B.brackets); if (sig === brSig) return; brSig = sig;
  $("#brList").replaceChildren(...B.brackets.map((p, i) => {
    const row = document.createElement("div"); row.className = "br-item";
    const field = (type, key, title) => {
      const el = document.createElement("input"); el.type = type; el.value = p[key]; el.title = title; el.setAttribute("aria-label", title);
      if (type === "number") { el.min = 0; el.max = NF; }
      el.onchange = () => brChange(() => {
        const q = B.brackets[i];
        q[key] = type === "number" ? Math.max(0, Math.min(NF, Math.round(+el.value) || 0)) : el.value;
        if (q.from > q.to) [q.from, q.to] = [q.to, q.from];
      });
      return el;
    };
    const del = Object.assign(document.createElement("button"), { textContent: "✕", title: "Parantezi sil", className: "mini-btn" });
    del.onclick = () => brChange(() => B.brackets.splice(i, 1));
    row.append(field("text", "label", "Parantez adı"), field("number", "from", "Başlangıç perdesi"), "–",
      field("number", "to", "Bitiş perdesi"), field("color", "color", "Parantez rengi"), del);
    return row;
  }));
}
$("#brToggle").onclick = () => { $("#brPanel").hidden = !$("#brPanel").hidden; $("#brToggle").classList.toggle("on", !$("#brPanel").hidden); redraw(); };
$("#brAdd").onclick = () => brChange(() => {
  B.sel.clear();
  const n = B.brackets.length, last = B.brackets[n-1];
  const from = last ? Math.min(last.to, NF - 3) : 5;
  B.brackets.push({ from, to: from + 3, label: "Mod " + (n+1), color: BR_COLORS[n % BR_COLORS.length] });
});

/* ---------- mod filtresi ---------- */
const modUI = [[B, "#modBtn", "#modMenu"], [C, "#modBtn2", "#modMenu2"]], modSig = [];
function renderMods() {
  modUI.forEach(([board, btn, menu], i) => {
    visibleBr(board);
    const nums = [...new Set(board.brackets.map(modNo).filter(n => n !== null))].sort((a, b) => a - b);
    const sig = nums + "|" + [...board.sel];
    if (sig === modSig[i]) return; modSig[i] = sig;
    $(btn).hidden = !nums.length;                      // "Mod N" parantezi yoksa düğme yer kaplamaz
    if (!nums.length) $(menu).classList.remove("open");
    const sel = [...board.sel].sort((a, b) => a - b);
    $(btn).textContent = "🎼 Modlar" + (sel.length ? ": " + sel.map(n => "Mod " + n).join(", ") : "") + " ▾";
    $(btn).classList.toggle("on", sel.length > 0);
    $(menu).replaceChildren(...[null, ...nums].map(n => {
      const b = Object.assign(document.createElement("button"), { textContent: n === null ? "Tümü" : "Mod " + n });
      b.classList.toggle("on", n === null ? !sel.length : board.sel.has(n));
      b.onclick = () => { if (n === null) board.sel.clear(); else board.sel.has(n) ? board.sel.delete(n) : board.sel.add(n); redraw(); };
      return b;
    }));
  });
}
modUI.forEach(([, btn, menu]) => {
  $(btn).onclick = e => { e.stopPropagation(); openMenu($(btn), $(menu)); };
  $(menu).onclick = e => e.stopPropagation();
});

/* ---------- Diagonal: kayıt + filtre ---------- */
function toggleDiagRec() {
  if (!B.rec) {
    B.rec = []; B.sel.clear(); B.dsel.clear();
    window.showToast?.("Notaları sırayla seç, sonra butona tekrar bas");
  } else {
    const cells = B.rec; B.rec = null;
    if (cells.length) {
      B.save();
      const n = Math.max(0, ...B.diags.map(d => d.n)) + 1;
      B.diags.push({ n, cells }); persist();
      window.showToast?.(`Diagonal ${n} kaydedildi`);
    }
  }
  redraw();
}
$("#diagBtn").onclick = toggleDiagRec;
document.addEventListener("keydown", e => { if (e.key === "Escape" && B.rec) { B.rec = null; redraw(); } });

const diagUI = [[B, "#dgBtn", "#dgMenu"], [C, "#dgBtn2", "#dgMenu2"]], dgSig = [];
function renderDiags() {
  $("#diagBtn").textContent = B.rec ? `✔ Diagonal Kaydet (${B.rec.length})` : "↗ Diagonal";
  $("#diagBtn").classList.toggle("on", !!B.rec);
  diagUI.forEach(([board, btn, menu], i) => {
    diagKeys(board);
    const nums = board.diags.map(d => d.n), sel = [...board.dsel].sort((a, b) => a - b);
    const sig = nums + "|" + sel;
    if (sig === dgSig[i]) return; dgSig[i] = sig;
    $(btn).hidden = !nums.length;
    if (!nums.length) $(menu).classList.remove("open");
    $(btn).textContent = "↗ Diagonaller" + (sel.length ? ": " + sel.join(", ") : "") + " ▾";
    $(btn).classList.toggle("on", sel.length > 0);
    const item = (text, on, fn) => {
      const b = Object.assign(document.createElement("button"), { textContent: text });
      b.classList.toggle("on", on); b.onclick = () => { board.rec = null; fn(); redraw(); };
      return b;
    };
    $(menu).replaceChildren(item("Tümü", !sel.length, () => board.dsel.clear()), ...nums.map(n => {
      const row = document.createElement("div"); row.className = "row";
      const pick = item("Diagonal " + n, board.dsel.has(n), () => board.dsel.has(n) ? board.dsel.delete(n) : board.dsel.add(n));
      pick.classList.add("grow"); row.append(pick);
      if (board === B) row.append(item("✕", false, () => {
        if (!confirm(`Diagonal ${n} silinsin mi?`)) return;
        B.save(); B.diags = B.diags.filter(d => d.n !== n); persist();
      }));
      return row;
    }));
  });
}
diagUI.forEach(([, btn, menu]) => {
  $(btn).onclick = e => { e.stopPropagation(); openMenu($(btn), $(menu)); };
  $(menu).onclick = e => e.stopPropagation();
});

/* ---------- araç çubuğu ---------- */
COLORS.forEach(([c, n]) => {
  const b = document.createElement("button");
  b.className = "sw"; b.title = n; b.style.background = c; b.dataset.c = c;
  b.onclick = () => setColor(c);
  $("#swatches").append(b);
});
function setColor(c) {
  S.color = c.toUpperCase(); S.eraser = false;
  $("#eraser").textContent = "Silgi: Kapalı"; $("#eraser").classList.remove("danger");
  document.querySelectorAll("#swatches .sw").forEach(b => b.classList.toggle("on", b.dataset.c === S.color));
  $("#colorDot").style.background = S.color;
  persist(); redraw();
}
$("#customColor").oninput = e => setColor(e.target.value);
function openMenu(btn, menu) {
  const was = menu.classList.contains("open");
  document.querySelectorAll(".dropdown-panel").forEach(p => p.classList.remove("open"));
  if (was) return;
  menu.classList.add("open");
  const z = window.UIZ || 1, r = btn.getBoundingClientRect();
  menu.style.right = "auto";
  menu.style.left = Math.max(8, Math.min(r.left / z, innerWidth / z - menu.offsetWidth - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(r.bottom / z + 6, innerHeight / z - menu.offsetHeight - 8)) + "px";
}
[["#colorBtn", "#colorMenu"], ["#mode", "#modeMenu"]].forEach(([b, m]) => {
  $(b).onclick = e => { e.stopPropagation(); openMenu($(b), $(m)); };
  $(m).onclick = e => e.stopPropagation();
});
MODES.forEach(([id, name]) => {
  const b = Object.assign(document.createElement("button"), { textContent: name });
  b.dataset.m = id;
  b.onclick = () => { setMode(id); persist(); redraw(); $("#modeMenu").classList.remove("open"); };
  $("#modeMenu").append(b);
});
function setMode(m) {
  S.mode = m;
  $("#mode").textContent = "Mod: " + MODES.find(x => x[0] === m)[1] + " ▾";
  document.querySelectorAll("#modeMenu button").forEach(b => b.classList.toggle("on", b.dataset.m === m));
  $("#mode").classList.toggle("on", m !== "split");
}
$("#eraser").onclick = () => {
  S.eraser = !S.eraser;
  $("#eraser").textContent = "Silgi: " + (S.eraser ? "AÇIK" : "Kapalı");
  $("#eraser").classList.toggle("danger", S.eraser);
  redraw();
};
$("#oct").onchange = e => { S.oct = e.target.checked; persist(); redraw(); };
$("#undo").onclick = () => { B.undo(); persist(); redraw(); };
$("#redo").onclick = () => { B.redo(); persist(); redraw(); };
$("#clear").onclick = () => { B.clear(); persist(); redraw(); };
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.target.matches("input")) return;
  if (e.key === "z") { e.preventDefault(); $("#undo").click(); }
  if (e.key === "y") { e.preventDefault(); $("#redo").click(); }
});
addEventListener("resize", redraw);

/* ---------- nota boya / hazır gam penceresi ---------- */
const dp = $("#dlgPaint"), dpColors = {}, dpChecks = {};
NOTES.forEach(n => {
  const d = document.createElement("div"), cb = document.createElement("input"), col = document.createElement("input");
  cb.type = "checkbox"; col.type = "color"; col.value = "#ff2a2a"; dpChecks[n] = cb; dpColors[n] = col;
  col.oninput = () => cb.checked = true;
  const l = document.createElement("label"); l.className = "chk"; l.append(cb, n);
  d.append(l, col); $("#dpGrid").append(d);
});
let dpSave = false;
function openPainter(save) {
  dpSave = save;
  $("#dpTitle").textContent = save ? "Hazır Gam Ekle (Nota Seçimi)" : "Notaları Klavyede Boya";
  $("#dpName").hidden = false; $("#dpClearRow").hidden = save;
  $("#dpName").placeholder = save ? "Gam adı (zorunlu)" : "Listeye kaydetmek için gam adı yaz (isteğe bağlı)";
  $("#dpOk").textContent = save ? "Listeye Kaydet" : "Klavyeye Uygula";
  $("#dpName").value = $("#name").value.trim();
  Object.values(dpColors).forEach(c => c.value = S.color.toLowerCase());
  dp.showModal();
}
$("#dpSame").onclick = () => {
  const any = Object.values(dpChecks).some(c => c.checked);
  NOTES.forEach(n => { if (!any || dpChecks[n].checked) dpColors[n].value = $("#dpSameColor").value; });
};
$("#dpNone").onclick = () => Object.values(dpChecks).forEach(c => c.checked = false);
dp.addEventListener("close", () => {
  if (dp.returnValue !== "ok") return;
  const map = {}; NOTES.forEach(n => { if (dpChecks[n].checked) map[n] = dpColors[n].value.toUpperCase(); });
  if (dpSave) {
    const name = $("#dpName").value.trim();
    if (!name) return alert("Lütfen hazır gam için bir isim yaz.");
    if (!Object.keys(map).length) return alert("Lütfen en az bir nota işaretle.");
    paintByName(map, true); storeScale(name);
  } else if (Object.keys(map).length || $("#dpClear").checked) paintByName(map, $("#dpClear").checked);
  const nm = $("#dpName").value.trim();
  if (!dpSave && nm && B.has()) storeScale(nm);
  persist(); redraw();
});
$("#preset").onclick = () => openPainter(true);
$("#notePaint").onclick = () => openPainter(false);

/* ---------- perde kaydırma penceresi ---------- */
$("#shift").onclick = () => {
  if (!B.has()) return alert("Kaydırmak için önce klavyeye birkaç nota çiz.");
  $("#shOff").value = S.shift.off; $("#shCol").value = S.shift.col.toLowerCase();
  $("#shChg").checked = S.shift.chg; $("#shKeep").checked = S.shift.keep;
  $("#dlgShift").showModal();
};
$("#dlgShift").addEventListener("close", e => {
  if (e.target.returnValue !== "ok") return;
  S.shift = { off: +$("#shOff").value || 0, col: $("#shCol").value.toUpperCase(), chg: $("#shChg").checked, keep: $("#shKeep").checked };
  shiftNotes(S.shift.off, S.shift.chg ? S.shift.col : null, S.shift.keep);
  persist(); redraw();
});

/* ---------- kayıtlı gamlar ---------- */
const find = n => S.scales.find(s => s.name === n);
function setCurrent(n) {
  S.current = n; $("#name").value = n || "";
  $("#capMain").textContent = n ? "Aktif Çalışma Alanı: " + n : "Aktif Çalışma Alanı (Yeni Gam)";
  renderList();
}
const nextOrder = () => Math.max(0, ...S.scales.map(s => s.order || 0)) + 1;
function storeScale(name) {
  const d = B.data();
  let s = find(name);
  if (s) s.data = d; else { s = { id: Cloud.newId(), name, order: nextOrder(), data: d }; S.scales.push(s); }
  Cloud.save(s); setCurrent(name); persist();
}
/* ---------- liste: sıralama + detaylı filtre ---------- */
const F = Object.assign({ notes: [], colors: [], mode: "all", min: "", max: "", by: "", cs: false, sort: "manual", open: false },
  (() => { try { return JSON.parse(localStorage.getItem("gam.listUI")) || {}; } catch { return {}; } })());
const saveUI = () => { try { localStorage.setItem("gam.listUI", JSON.stringify(F)); } catch {} };
const trLower = x => x.toLocaleLowerCase("tr");
function scaleInfo(s) {
  const ns = new Set(), cs = new Set();
  for (const [k, v] of Object.entries(s.data?.notes || {})) {
    const [st, f] = k.split(",").map(Number); ns.add(NOTES[(OPEN[st] + f) % 12]); v.forEach(c => cs.add(c.toUpperCase()));
  }
  for (const c of Object.values(s.data?.rings || {})) cs.add(c.toUpperCase());
  return { ns, cs };
}
const SORTS = {
  az: (a, b) => a.name.localeCompare(b.name, "tr", { sensitivity: "base", numeric: true }),
  za: (a, b) => b.name.localeCompare(a.name, "tr", { sensitivity: "base", numeric: true }),
  new: (a, b) => (b.t || 0) - (a.t || 0), old: (a, b) => (a.t || 0) - (b.t || 0),
  many: (a, b) => scaleInfo(b).ns.size - scaleInfo(a).ns.size, few: (a, b) => scaleInfo(a).ns.size - scaleInfo(b).ns.size
};
const activeCount = q => (q ? 1 : 0) + (F.notes.length ? 1 : 0) + (F.colors.length ? 1 : 0) + (F.min !== "" || F.max !== "" ? 1 : 0) + (F.by ? 1 : 0);
function passes(s, q) {
  if (q && !(F.cs ? s.name.includes(q) : trLower(s.name).includes(trLower(q)))) return false;
  const i = scaleInfo(s), test = (sel, set) => !sel.length || (F.mode === "all" ? sel.every(x => set.has(x)) : sel.some(x => set.has(x)));
  if (!test(F.notes, i.ns) || !test(F.colors, i.cs)) return false;
  if (F.min !== "" && i.ns.size < +F.min) return false;
  if (F.max !== "" && i.ns.size > +F.max) return false;
  return !F.by || s.by === F.by;
}
$("#fNotes").innerHTML = NOTES.map(n => `<button class="chip" data-n="${n}">${n}</button>`).join("");
function buildFilterUI() {
  const used = [...new Set(S.scales.flatMap(s => [...scaleInfo(s).cs]))];
  $("#fColors").innerHTML = used.map(c => `<button class="chip sw" data-c="${c}" style="background:${c}" title="${c}"></button>`).join("") || '<span class="hint">Renk yok</span>';
  const bys = [...new Set(S.scales.map(s => s.by).filter(Boolean))];
  $("#fBy").innerHTML = '<option value="">Hepsi</option>' + bys.map(b => `<option value="${b}">${b.split("@")[0]}</option>`).join("");
  if (F.by && !bys.includes(F.by)) F.by = "";
  $("#fBy").value = F.by;
  document.querySelectorAll("#fNotes .chip").forEach(b => b.classList.toggle("on", F.notes.includes(b.dataset.n)));
  document.querySelectorAll("#fColors .chip").forEach(b => b.classList.toggle("on", F.colors.includes(b.dataset.c)));
}
function renderList() {
  const ul = $("#gList"); ul.innerHTML = ""; buildFilterUI();
  const q = $("#search").value.trim(), act = activeCount(q);
  let view = S.scales.filter(s => passes(s, q));
  if (F.sort !== "manual") view = [...view].sort(SORTS[F.sort]);
  const dragOK = F.sort === "manual" && !act;
  $("#fbtn").textContent = "🔎 Filtre" + (act ? ` (${act})` : ""); $("#fbtn").classList.toggle("on", act > 0);
  $("#listCount").textContent = `${view.length} / ${S.scales.length} gam`;
  $("#pinOrder").hidden = F.sort === "manual" || act > 0;
  let dragged = null;
  view.forEach(s => {
    const li = document.createElement("li"), n = document.createElement("span"), m = document.createElement("small");
    n.textContent = s.name; m.textContent = scaleInfo(s).ns.size + " nota"; li.append(n, m);
    li.draggable = dragOK; li.className = s.name === S.current ? "sel" : "";
    li.onclick = () => {
      setCurrent(s.name); B.set(s.data, true); persist(); redraw();
      if (document.body.classList.contains("view-phone")) $("#bList").click();   // telefonda seçince liste kapanır
    };
    li.ondblclick = renameScale;
    li.ondragstart = () => dragged = s;
    li.ondragover = e => { e.preventDefault(); li.classList.add("over"); };
    li.ondragleave = () => li.classList.remove("over");
    li.ondrop = () => {
      if (!dragged || dragged === s) return;
      S.scales.splice(S.scales.indexOf(dragged), 1);
      S.scales.splice(S.scales.indexOf(s), 0, dragged);
      S.scales.forEach((x, i) => x.order = i + 1);
      Cloud.reorder(S.scales.map(x => x.id)); renderList();
    };
    ul.append(li);
  });
}
$("#sortSel").value = F.sort; $("#fMin").value = F.min; $("#fMax").value = F.max; $("#fCase").checked = F.cs;
document.querySelector(`input[name=nmode][value=${F.mode}]`).checked = true; $("#fpanel").hidden = !F.open;
const upd = () => { saveUI(); renderList(); };
$("#sortSel").onchange = e => { F.sort = e.target.value; upd(); };
$("#fbtn").onclick = () => { F.open = !F.open; $("#fpanel").hidden = !F.open; saveUI(); };
$("#fpanel").onclick = e => {
  const b = e.target.closest("[data-n],[data-c]"); if (!b) return;
  const key = b.dataset.n ? "notes" : "colors", v = b.dataset.n || b.dataset.c, i = F[key].indexOf(v);
  i < 0 ? F[key].push(v) : F[key].splice(i, 1); upd();
};
document.querySelectorAll("input[name=nmode]").forEach(x => x.onchange = () => { F.mode = x.value; upd(); });
$("#fMin").oninput = e => { F.min = e.target.value; upd(); };
$("#fMax").oninput = e => { F.max = e.target.value; upd(); };
$("#fBy").onchange = e => { F.by = e.target.value; upd(); };
$("#fCase").onchange = e => { F.cs = e.target.checked; upd(); };
$("#fReset").onclick = () => { Object.assign(F, { notes: [], colors: [], mode: "all", min: "", max: "", by: "", cs: false }); $("#search").value = "";
  $("#fMin").value = $("#fMax").value = ""; $("#fCase").checked = false; document.querySelector("input[name=nmode][value=all]").checked = true; upd(); };
$("#pinOrder").onclick = () => {
  if (!confirm("Bu sıra ortak listede herkes için kalıcı olacak. Emin misin?")) return;
  S.scales = [...S.scales].sort(SORTS[F.sort]); S.scales.forEach((x, i) => x.order = i + 1);
  Cloud.reorder(S.scales.map(x => x.id)); F.sort = "manual"; $("#sortSel").value = "manual"; saveUI(); renderList();
  window.showToast?.("Sıralama herkes için kaydedildi");
};
$("#search").oninput = renderList;
$("#save").onclick = () => {
  const n = $("#name").value.trim();
  if (!n) { alert("Lütfen kaydetmek için bir gam adı yaz."); return $("#name").focus(); }
  storeScale(n);
};
$("#name").addEventListener("keydown", e => { if (e.key === "Enter") $("#save").click(); });
$("#new").onclick = () => { B.clear(); setCurrent(null); persist(); redraw(); $("#name").focus(); };
function renameScale() {
  const s = find(S.current); if (!s) return alert("Yeniden adlandırmak için listeden bir gam seç.");
  const n = (prompt("Yeni gam adı:", s.name) || "").trim();
  if (!n || n === s.name) return;
  if (find(n)) return alert(`'${n}' adında bir gam zaten kayıtlı.`);
  if (S.cmp === s.name) { S.cmp = n; $("#capCmp").textContent = "Karşılaştırılan Gam: " + n; }
  s.name = n; Cloud.rename(s.id, n); setCurrent(n); persist();
}
$("#rename").onclick = renameScale;
$("#del").onclick = () => {
  const s = find(S.current); if (!s) return alert("Silmek için listeden bir gam seç.");
  if (!confirm(`'${s.name}' gamı ortak listeden silinecek, herkes için kaybolur. Emin misin?`)) return;
  Cloud.remove(s.id); S.scales.splice(S.scales.indexOf(s), 1);
  if (S.cmp === s.name) closeCompare();
  setCurrent(null); persist();
};
$("#export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S.scales, null, 2)], { type: "application/json" }));
  a.download = "kayitli_gamlar.json"; a.click(); URL.revokeObjectURL(a.href);
};
function upsertScale(name, data) {
  let s = find(name);
  if (s) s.data = data; else { s = { id: Cloud.newId(), name, order: nextOrder(), data }; S.scales.push(s); }
  Cloud.save(s);
}
$("#import").onclick = () => $("#importFile").click();
$("#importFile").onchange = async e => {
  try {
    const arr = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(arr)) throw 0;
    arr.forEach(x => { if (x.name && x.data) upsertScale(x.name, x.data); });
    renderList();
  } catch { alert("Geçersiz yedek dosyası."); }
  e.target.value = "";
};

/* ---------- karşılaştırma ---------- */
$("#compare").onclick = () => {
  if (!S.scales.length) return alert("Karşılaştırma için önce en az bir gam kaydetmelisin.");
  const d = document.createElement("dialog"); d.className = "pngdlg small";
  d.innerHTML = `<div class="dh"><span>Karşılaştırılacak Gamı Seç</span><button type="button" class="mini-btn x">✕</button></div>
    <div class="pk-body"><div class="pk-left"><input class="cq" type="search" placeholder="🔍 Gam ara... (Enter: ilkini seç)"><div class="pk-list"></div><div class="hint cc"></div></div></div>
    <div class="pk-foot"><button class="cclose">Karşılaştırmayı Kapat</button><button class="cx">İptal</button></div>`;
  document.body.append(d);
  const list = d.querySelector(".pk-list"), q = d.querySelector(".cq"), cnt = d.querySelector(".cc");
  const names = S.scales.map(x => x.name).sort((a, b) => a.localeCompare(b, "tr", { sensitivity: "base", numeric: true }));
  const pick = n => { showCompare(n); d.close(); };
  names.forEach(n => {
    const it = document.createElement("div"); it.className = "pk-item"; it.dataset.name = n;
    const t = document.createElement("span"); t.textContent = n; t.style.flex = "1";
    const m = document.createElement("small"); m.textContent = n === S.cmp ? "şu an açık" : ""; m.style.opacity = ".6";
    it.append(t, m); it.onclick = () => pick(n); list.append(it);
  });
  const filter = () => {
    const t = trLower(q.value.trim()); let c = 0;
    list.querySelectorAll(".pk-item").forEach(it => { const ok = !t || trLower(it.dataset.name).includes(t); it.hidden = !ok; if (ok) c++; });
    cnt.textContent = `${c} / ${names.length} gam`;
  };
  q.oninput = filter; filter();
  q.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); const f = [...list.children].find(x => !x.hidden); if (f) pick(f.dataset.name); } };
  d.querySelector(".cclose").hidden = !S.cmp; d.querySelector(".cclose").onclick = () => { closeCompare(); d.close(); };
  d.querySelector(".cx").onclick = d.querySelector(".x").onclick = () => d.close();
  d.addEventListener("close", () => d.remove()); d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.showModal(); q.focus();
};
function showCompare(name) {
  const s = find(name); if (!s) return;
  S.cmp = name; C.set(s.data); $("#capCmp").textContent = "Karşılaştırılan Gam: " + name;
  $("#cmpBox").hidden = false; persist(); redraw();
}
function closeCompare() { S.cmp = null; $("#cmpBox").hidden = true; persist(); }
$("#cmpClose").onclick = closeCompare;

/* ---------- kalıcılık (localStorage) ---------- */
function persist() {
  try {
    localStorage.setItem("gam.settings", JSON.stringify({
      color: S.color, mode: S.mode, oct: S.oct, shift: S.shift, current: S.current, cmp: S.cmp, board: B.data(), input: $("#name").value }));
  } catch {}
}
(function init() {
  let set = {};
  try { set = JSON.parse(localStorage.getItem("gam.settings")) || {}; } catch {}
  S.oct = set.oct !== false; $("#oct").checked = S.oct;
  if (set.shift) S.shift = set.shift;
  setMode(MODES.some(m => m[0] === set.mode) ? set.mode : "split");
  if (set.board) B.set(set.board);
  setColor(set.color || "#FF2A2A");
  setCurrent(set.current || null);
  if (set.input) $("#name").value = set.input;
  S.pendingCmp = set.cmp || null;
  redraw();
})();

addEventListener("themechange", redraw);
addEventListener("viewchange", redraw);

$("#quickSave").onclick = () => {
  if (!B.has()) return window.showToast?.("Önce klavyeye bir desen çiz");
  const n = $("#name").value.trim() || S.current || (prompt("Gam adı:") || "").trim();
  if (!n) return;
  storeScale(n); window.showToast?.("Listeye kaydedildi: " + n);
};
new ResizeObserver(() => requestAnimationFrame(redraw)).observe(cvMain.parentElement);
new ResizeObserver(() => requestAnimationFrame(redraw)).observe(cvCmp.parentElement);   // liste açılırken klavye akıcı küçülür

/* ---------- ortak (Firebase) gam listesi ---------- */
addEventListener("scales", e => {
  S.scales = e.detail;
  if (S.current && !find(S.current) && S.scales.length) setCurrent(null);
  if (S.cmp && find(S.cmp)) { C.set(find(S.cmp).data); } else if (S.cmp) closeCompare();
  if (S.pendingCmp && find(S.pendingCmp)) { showCompare(S.pendingCmp); S.pendingCmp = null; }
  renderList(); redraw();
  // bu cihazda eskiden (yerelde) kayıtlı gamlar varsa bir kez buluta aktarmayı öner
  if (window.CLOUD_USER && !S.migrated) {
    S.migrated = true;
    let old = []; try { old = JSON.parse(localStorage.getItem("gam.scales")) || []; } catch {}
    const fresh = old.filter(x => x.name && x.data && !find(x.name));
    if (!fresh.length) { if (old.length) localStorage.removeItem("gam.scales"); }
    else if (confirm(`Bu cihazda ${fresh.length} eski gam var. Ortak listeye aktarılsın mı?`)) {
      fresh.forEach(x => upsertScale(x.name, x.data)); localStorage.removeItem("gam.scales"); renderList();
    }
  }
});
