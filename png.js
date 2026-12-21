/* PNG kaydetme: tek PNG, toplu PNG (klasöre/zip) ve kolaj — Python uygulamasındaki akışın aynısı */
(() => {
"use strict";
const SIZE = { w: 1000, h: 300 }, TITLE_H = 48;
const toast = m => window.showToast?.(m);
const safe = n => ((n || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "gam");
const blobOf = c => new Promise(r => c.toBlob(r, "image/png"));
function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const byName = n => S.scales.find(s => s.name === n);
const sorted = () => S.scales.map(s => s.name).sort((a, b) => a.localeCompare(b, "tr", { sensitivity: "base", numeric: true }));

/* tek bir gam kartı (başlık + klavye) */
function card(data, name, scale = 2, brH = bracketLayout(data.brackets || [], SIZE.w).h) {
  const bc = document.createElement("canvas");
  draw(bc, { notes: data.notes || {}, rings: data.rings || {}, brackets: data.brackets || [] }, null, scale, { w: SIZE.w, h: SIZE.h + brH });
  const th = name ? TITLE_H : 0, c = document.createElement("canvas");
  c.width = SIZE.w * scale; c.height = (SIZE.h + brH + th) * scale;
  const g = c.getContext("2d"); g.fillStyle = T.inp; g.fillRect(0, 0, c.width, c.height);
  if (name) {
    g.fillStyle = T.fg; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 ${26 * scale}px "Segoe UI",system-ui,sans-serif`; g.fillText(name, c.width / 2, (th / 2 + 6) * scale);
  }
  g.drawImage(bc, 0, th * scale); return c;
}

/* kolaj: seçili kartlar sütun/satır dizilir, ortalı büyük başlık */
function collage(names, cols, scale, title) {
  const brH = Math.max(0, ...names.map(n => bracketLayout(byName(n).data.brackets || [], SIZE.w).h));   // kartlar eşit boyda olsun
  const cards = names.map(n => card(byName(n).data, n, scale, brH));
  const cw = cards[0].width, ch = cards[0].height, ac = Math.min(cols, cards.length), rows = Math.ceil(cards.length / ac);
  const gap = 20 * scale, pad = 28 * scale, th = title ? 88 * scale : 0;
  const c = document.createElement("canvas"); c.width = pad * 2 + ac * cw + (ac - 1) * gap; c.height = pad * 2 + th + rows * ch + (rows - 1) * gap;
  const g = c.getContext("2d"); g.fillStyle = T.inp; g.fillRect(0, 0, c.width, c.height);
  if (title) {
    g.fillStyle = T.fg; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 ${46 * scale}px "Segoe UI",system-ui,sans-serif`; g.fillText(title, c.width / 2, pad * .6 + th / 2, c.width - pad * 2);
  }
  cards.forEach((k, i) => g.drawImage(k, pad + (i % ac) * (cw + gap), pad + th + Math.floor(i / ac) * (ch + gap)));
  return c;
}

/* seçim listesi: arama (parantez içi yok sayılır) + Aa + tümünü seç/temizle */
function picker(onChange) {
  const el = document.createElement("div"); el.className = "pk-left";
  el.innerHTML = `<div class="row"><input class="pk-q" placeholder="🔍 Gam ara..." style="flex:1;min-width:0"><button class="pk-aa on" title="Büyük/küçük harf duyarlı">Aa</button></div>
    <div class="row"><button class="pk-all grow">Tümünü Seç</button><button class="pk-none grow">Temizle</button></div><div class="pk-list"></div>`;
  const list = el.querySelector(".pk-list"), q = el.querySelector(".pk-q"), aa = el.querySelector(".pk-aa");
  list.innerHTML = sorted().map(n => `<label class="pk-item"><input type="checkbox" checked><span></span></label>`).join("");
  list.querySelectorAll(".pk-item").forEach((li, i) => { li.dataset.name = sorted()[i]; li.querySelector("span").textContent = sorted()[i]; });
  const items = [...list.children], chk = li => li.querySelector("input");
  const filter = () => {
    items.forEach(li => {
      const hay = li.dataset.name.replace(/\([^)]*\)/g, ""), t = q.value;
      li.hidden = !!t && !(aa.classList.contains("on") ? hay.includes(t) : hay.toLocaleLowerCase("tr").includes(t.toLocaleLowerCase("tr")));
    });
  };
  const sel = () => items.filter(li => chk(li).checked).map(li => li.dataset.name);
  q.oninput = filter; aa.onclick = () => { aa.classList.toggle("on"); filter(); };
  const setVis = v => { items.forEach(li => { if (!li.hidden) chk(li).checked = v; }); onChange(); };
  el.querySelector(".pk-all").onclick = () => setVis(true); el.querySelector(".pk-none").onclick = () => setVis(false);
  list.onchange = onChange;
  return { el, sel };
}

function dialog(cls, title, bodyEl, footEl) {
  const d = document.createElement("dialog"); d.className = "pngdlg " + cls;
  d.innerHTML = `<div class="dh"><span>${title}</span><button type="button" class="mini-btn x">✕</button></div>`;
  const body = document.createElement("div"); body.className = "pk-body"; body.append(...bodyEl);
  const foot = document.createElement("div"); foot.className = "pk-foot"; foot.append(...footEl);
  d.append(body, foot); document.body.append(d);
  d.querySelector(".x").onclick = () => d.close();
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.showModal(); return d;
}
const needScales = () => S.scales.length ? true : (toast("Önce listeye en az bir gam kaydetmelisin"), false);

/* ---- tek PNG ---- */
$("#png").onclick = async () => {
  const name = S.current || $("#name").value.trim();
  download(await blobOf(card(B.data(), name, 2)), safe(name || "gam_deseni") + ".png");
  toast("PNG kaydedildi");
};

/* ---- ZIP (klasör seçilemeyen tarayıcılar için) ---- */
function crc32(u) {
  const t = crc32.t || (crc32.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
  let x = ~0; for (let i = 0; i < u.length; i++) x = t[(x ^ u[i]) & 255] ^ (x >>> 8); return ~x >>> 0;
}
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    cen.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + sz;
  }
  const cs = cen.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], { type: "application/zip" });
}

/* ---- toplu PNG ---- */
$("#pngBatch").onclick = () => {
  if (!needScales()) return;
  const lbl = document.createElement("div"); lbl.className = "hint";
  const pk = picker(() => lbl.textContent = `${pk.sel().length} gam seçildi (her biri ayrı PNG kaydedilecek)`);
  pk.el.prepend(Object.assign(document.createElement("b"), { textContent: "Kaydedilecek Gamları Seç" })); pk.el.append(lbl);
  const cancel = Object.assign(document.createElement("button"), { textContent: "İptal" });
  const go = Object.assign(document.createElement("button"), { textContent: window.showDirectoryPicker ? "Klasöre Kaydet" : "ZIP olarak Kaydet", className: "on" });
  const d = dialog("small", "Toplu PNG Kaydet", [pk.el], [cancel, go]); pk.el.querySelector(".pk-list").dispatchEvent(new Event("change")); lbl.textContent = `${pk.sel().length} gam seçildi (her biri ayrı PNG kaydedilecek)`;
  cancel.onclick = () => d.close();
  go.onclick = async () => {
    const names = pk.sel(); if (!names.length) return toast("Kaydetmek için en az bir gam seç");
    const used = new Set(), fname = n => { let f = safe(n), k = 2; while (used.has(f.toLowerCase())) f = safe(n) + "_" + k++; used.add(f.toLowerCase()); return f + ".png"; };
    go.disabled = true;
    try {
      if (window.showDirectoryPicker) {
        const dir = await showDirectoryPicker({ mode: "readwrite" });
        for (const n of names) { const w = await (await dir.getFileHandle(fname(n), { create: true })).createWritable(); await w.write(await blobOf(card(byName(n).data, n, 2))); await w.close(); }
        toast(`${names.length} gam ayrı PNG olarak klasöre kaydedildi`);
      } else {
        const files = []; for (const n of names) files.push({ name: fname(n), data: new Uint8Array(await (await blobOf(card(byName(n).data, n, 2))).arrayBuffer()) });
        download(makeZip(files), "gam_png_dosyalari.zip"); toast(`${names.length} PNG, ZIP içinde indirildi`);
      }
      d.close();
    } catch (e) { if (e.name !== "AbortError") toast("Kaydedilemedi: " + e.message); go.disabled = false; }
  };
};

/* ---- kolaj ---- */
$("#pngCollage").onclick = () => {
  if (!needScales()) return;
  const right = document.createElement("div"); right.className = "pk-right";
  right.innerHTML = `<div class="row"><b class="grow">Kolaj Önizlemesi</b><span>Önizleme Boyutu:</span><input type="range" class="zoom" min="20" max="100" value="50" style="width:160px"><span class="zv" style="width:44px">%50</span></div><div class="pk-prev"></div>`;
  const prev = right.querySelector(".pk-prev"), zoom = right.querySelector(".zoom"), zv = right.querySelector(".zv");
  const left = document.createElement("div"); left.className = "pk-left";
  left.innerHTML = `<b>Kolaj Başlığı:</b><input class="ct" placeholder="Örn: Pentatonikler, Majör Gamlar..."><b>Gamları Seç (Alfabetik)</b>`;
  let raw = null, tm;
  const info = document.createElement("div"); info.className = "hint";
  const cols = Object.assign(document.createElement("input"), { type: "number", min: 1, max: 10, value: 2 }); cols.style.width = "70px";
  const pk = picker(() => { clearTimeout(tm); tm = setTimeout(update, 120); });
  const applyZoom = () => { zv.textContent = "%" + zoom.value; const c = prev.querySelector("canvas"); if (c && raw) c.style.width = Math.max(1, raw.width * zoom.value / 100) + "px"; };
  function update() {
    const names = pk.sel(); prev.innerHTML = "";
    if (!names.length) { raw = null; info.textContent = "Seçili gam yok"; prev.textContent = "Önizleme için soldan en az bir gam seç."; return; }
    const n = Math.max(1, Math.min(10, +cols.value || 1)), ac = Math.min(n, names.length);
    info.textContent = `${names.length} gam  •  ${ac} sütun × ${Math.ceil(names.length / ac)} satır`;
    raw = collage(names, n, 1, left.querySelector(".ct").value.trim()); prev.append(raw); raw.style.maxWidth = "none"; applyZoom();
  }
  const colRow = document.createElement("div"); colRow.className = "row"; colRow.append(Object.assign(document.createElement("b"), { textContent: "Sütun Sayısı:" }), cols);
  const save = Object.assign(document.createElement("button"), { textContent: "Kolajı PNG Kaydet", className: "on" });
  left.append(...pk.el.children, colRow, info, save);   // arama, seç/temizle, liste
  const d = dialog("", "Gam Kolajı Oluştur", [left, right], []);
  left.querySelector(".ct").oninput = cols.oninput = () => { clearTimeout(tm); tm = setTimeout(update, 150); };
  zoom.oninput = applyZoom; update();
  save.onclick = async () => {
    const names = pk.sel(); if (!names.length) return toast("Kaydetmek için en az bir gam seç");
    const title = left.querySelector(".ct").value.trim();
    download(await blobOf(collage(names, Math.max(1, Math.min(10, +cols.value || 1)), 2, title)), safe(title || "gam_kolaji") + ".png");
    toast("Kolaj yüksek çözünürlüklü PNG olarak kaydedildi");
  };
};
})();
