/* ---------- klavye kısayolları (Ctrl+K ile aç / kapat) ---------- */
(() => {
  const el = id => document.getElementById(id);
  const HELP = "1–5: mod filtresi · 6/8: küçült/büyüt · 7: akort · 9: odak · ↑↓: liste";
  let on = true;
  try { on = localStorage.getItem("gam.keys") !== "0"; } catch {}

  function paint() {
    el("bKeys").classList.toggle("on", on);
    el("bKeys").title = `Kısayollar ${on ? "açık" : "kapalı"} (Ctrl+K) · ${HELP}`;
  }
  function toggle() {
    on = !on;
    try { localStorage.setItem("gam.keys", on ? "1" : "0"); } catch {}
    paint();
    showToast(on ? `Kısayollar açık · ${HELP}` : "Kısayollar kapalı (Ctrl+K ile aç)");
  }

  function stepList(dir) {
    const items = [...document.querySelectorAll("#gList li")];
    if (!items.length) return;
    const i = items.findIndex(li => li.classList.contains("sel"));
    const next = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + dir));
    if (next === i) return;
    const closed = el("listPanel").classList.contains("closed");
    items[next].click();
    // telefonda tıklama listeyi aç/kapa yapıyor; eski durumunu koru
    if (el("listPanel").classList.contains("closed") !== closed) el("bList").click();
    document.querySelector("#gList li.sel")?.scrollIntoView({ block: "nearest" });
  }

  function toggleMod(n) {
    if (!B.brackets.some(p => modNo(p) === n)) return showToast(`Mod ${n} parantezi yok`);
    B.sel.has(n) ? B.sel.delete(n) : B.sel.add(n);   // hiçbiri seçili değilse tüm klavye görünür
    redraw();
  }

  document.addEventListener("keydown", e => {
    if (document.querySelector("dialog[open]") || !el("bKeys").getClientRects().length && !el("fb").getClientRects().length) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyK") { e.preventDefault(); if (!e.repeat) toggle(); return; }
    if (!on || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches?.("input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable]")) return;

    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); return stepList(e.key === "ArrowUp" ? -1 : 1); }

    const d = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (!d || e.shiftKey) return;
    e.preventDefault();
    if (d === "6") return el("scDec").click();
    if (d === "8") return el("scInc").click();
    if (e.repeat) return;
    if (d <= "5") toggleMod(+d);
    else if (d === "7") el("bTuner").click();
    else if (d === "9") el(document.body.classList.contains("focus-mode") ? "bFocusOff" : "bFocus").click();
  });

  el("bKeys").onclick = toggle;
  paint();
})();
