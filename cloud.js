// Firebase: Repertuar sitesiyle aynı proje, aynı giriş. Gamlar "gam_scales" koleksiyonunda ortak tutulur.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBj6fpdDPWYCHdA8pkayUwVDYM-gHJtqDI",
  authDomain: "gitar-repertuar.firebaseapp.com",
  projectId: "gitar-repertuar",
  appId: "1:68055404844:web:cd3ff91b3c4f0716f1dc89"
};

const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const $ = id => document.getElementById(id), COL = "gam_scales";
const fail = e => alert("Kaydedilemedi: " + e.message + (e.code === "permission-denied" ? "\n(Firestore kurallarına gam_scales eklenmemiş olabilir.)" : ""));

$("lf").onsubmit = async e => {
  e.preventDefault(); $("err").textContent = "";
  try { await signInWithEmailAndPassword(auth, $("em").value, $("pw").value); }
  catch { $("err").textContent = "Giriş başarısız: e-posta/şifre hatalı ya da yetkin yok."; }
};
$("bOut").onclick = () => signOut(auth);

window.Cloud = {
  newId: () => doc(collection(db, COL)).id,
  save: s => setDoc(doc(db, COL, s.id), { name: s.name, order: s.order, data: JSON.stringify(s.data), by: auth.currentUser?.email || "", t: Date.now() }).catch(fail),
  rename: (id, name) => setDoc(doc(db, COL, id), { name }, { merge: true }).catch(fail),
  remove: id => deleteDoc(doc(db, COL, id)).catch(fail),
  reorder: ids => { const b = writeBatch(db); ids.forEach((id, i) => b.set(doc(db, COL, id), { order: i + 1 }, { merge: true })); return b.commit().catch(fail); }
};

let unsub = null;
onAuthStateChanged(auth, u => {
  $("login").style.display = u ? "none" : "flex";
  $("app").style.display = u ? "flex" : "none";
  window.CLOUD_USER = u ? (u.email || "giriş yapıldı") : null;
  $("bOut").title = u ? "Çıkış yap (" + (u.email || "") + ")" : "Çıkış yap";
  if (unsub) { unsub(); unsub = null; }
  if (!u) return window.dispatchEvent(new CustomEvent("scales", { detail: [] }));
  unsub = onSnapshot(collection(db, COL), snap => {
    const arr = snap.docs.map(d => { const x = d.data(); let data = {}; try { data = JSON.parse(x.data); } catch {}
      return { id: d.id, name: x.name || "", order: x.order ?? 1e9, by: x.by || "", t: x.t || 0, data }; })
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "tr"));
    window.dispatchEvent(new CustomEvent("scales", { detail: arr }));
  }, e => alert("Gamlar okunamadı: " + e.message + (e.code === "permission-denied" ? "\nFirestore kurallarına gam_scales için izin eklemelisin." : "")));
});
