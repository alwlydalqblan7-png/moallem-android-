import { checkRecords, sameData, mergeThreeWay, replaceRecords } from "./sync-reconcile.js";
const API = (import.meta.env.VITE_SYNC_API_URL || "https://moallem-sync.liondangerous65.workers.dev").trim().replace(/\/+$/, "").replace(/\/api$/i, "");
const PREFIX = "m2_";
const RESUMED = "moallem.primary.sync.confirmed";
const ACCOUNT_KEY = "moallem.sync.account";
const DB_NAME = "moallem_cloud_sync";
const STORE = "state";
let account = null, cryptoKey = null, baseline = null, version = 0, busy = false, applying = false, timer = 0;
const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (bytes) => {
  const view = new Uint8Array(bytes); let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
};
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const localKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(Boolean);
const localData = () => Object.fromEntries(localKeys().filter((k) => k.startsWith(PREFIX)).sort().map((k) => [k, localStorage.getItem(k)]));
const api = async (path, method = "GET", body = null, auth = true) => {
  if (!API) throw new Error("عنوان خدمة المزامنة غير مضبوط.");
  const headers = { "Content-Type": "application/json" };
  if (auth && account) { headers.Authorization = "Bearer " + account.token; headers["X-Moallem-Account"] = account.email; }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(API + path, { signal:controller.signal, method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || "تعذر الاتصال"); e.code = data.error; e.data = data; throw e; }
    return data;
  } finally { clearTimeout(timeout); }
};
const db = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const localGet = async (key) => { const d = await db(); return new Promise((resolve, reject) => { const r = d.transaction(STORE).objectStore(STORE).get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); };
const localPut = async (key, value) => { const d = await db(); return new Promise((resolve, reject) => { const tx = d.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(value, key); tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); }); };
const localDelete = async (key) => { const d = await db(); return new Promise((resolve, reject) => { const r = d.transaction(STORE, "readwrite").objectStore(STORE).delete(key); r.onsuccess = () => resolve(); r.onerror = () => reject(r.error); }); };
const deriveKey = async (password, saltHex) => {
  const material = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  const salt = Uint8Array.from(saltHex.match(/../g), (x) => parseInt(x, 16));
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
};
const encrypt = async (data) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, enc.encode(JSON.stringify(data)));
  return { iv: toB64(iv), ciphertext: toB64(cipher) };
};
const decrypt = async (snapshot) => {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(snapshot.iv) }, cryptoKey, fromB64(snapshot.ciphertext));
  const value = JSON.parse(dec.decode(plain));
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((k) => !k.startsWith(PREFIX))) throw new Error("تعذّر التحقق من بيانات الحساب.");
  return value;
};
const saveAccount = () => localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
const restoreAccount = async () => {
  try {
    account = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
    if (!account?.email || !account?.token) return false;
    cryptoKey = await localGet("key:" + account.email);
    baseline = await localGet("baseline:" + account.email) || null;
    version = Number(account.version) || 0;
    if (!cryptoKey) throw new Error("key unavailable"); return true;
  } catch { account = null; return false; }
};
let banner, dialog, statusText, pending = false, paused = false, lastMessage = "", lastKind = "";
const status = (message, kind = "") => {
  lastMessage = message;
  lastKind = kind;
  if (statusText) { statusText.textContent = message; statusText.dataset.kind = kind; }
  if (banner) {
    banner.title = message;
    banner.dataset.kind = kind;
    banner.textContent = !account ? "مزامنة معلّم" : kind === "error" ? "تعذّرت المزامنة" :
      kind === "offline" ? "دون إنترنت" : kind === "review" ? "راجع المزامنة" :
      kind === "ok" ? "المزامنة ✓" : "مزامنة…";
  }
};
const checkLocal = local => {
  if (!sameData(localData(), local)) throw new Error("تغيّرت بيانات الجهاز. اضغط زامن الآن للمراجعة من جديد.");
};
const remember = async data => {
  await localPut("baseline:" + account.email, data);
  baseline = data;
};
const applyData = async (data, local) => {
  await localPut("pre-sync-backup:" + account.email, local);
  checkLocal(local);
  applying = true;
  try {
    replaceRecords(localStorage, local, data);
    await remember(data);
    location.reload();
  } catch (e) {
    applying = false;
    throw e;
  }
};
const upload = async (data, expected) => {
  const snapshot = await encrypt(data);
  const result = await api("/api/data", "PUT", { expectedVersion: expected, snapshot });
  if (result.version !== expected + 1) throw new Error("تعذر تأكيد الحفظ.");
  version = result.version; account.version = version; saveAccount();
  status("تمت المزامنة الآن", "ok");
};
const summary = data => JSON.parse(data.m2_students).length + " طالب، " +
  Object.keys(JSON.parse(data.m2_gradebooks)).length + " دفتر علامات";
const reportError = error => {
  const msg = error.code === "snapshot_too_large" ? "حجم البيانات يتجاوز حد المزامنة. احتفظ بنسخة احتياطية ولا تحذف أي بيانات." :
    error.code === "version_conflict" ? "تغيّر الحساب. اضغط زامن الآن لمراجعة أحدث نسخة." :
    error?.message || "تعذرت المزامنة";
  status(msg, "error");
};
const review = (message, actions) => {
  pending = true;
  status(message, "review");
  openDialog(message, actions);
};
const synchronize = async () => {
  if (pending || paused || applying || busy || !account || !cryptoKey) return;
  if (!navigator.onLine) { status("غير متصل؛ ستبقى البيانات على الجهاز", "offline"); return; }
  busy = true;
  try {
    const remote = await api("/api/data");
    if (!Number.isSafeInteger(remote.version) || remote.version < version ||
        (remote.version === 0 ? remote.snapshot !== null : !remote.snapshot))
      throw new Error("تعذر التحقق من إصدار الحساب؛ لم تُستبدل البيانات.");
    const cloud = remote.snapshot ? checkRecords(await decrypt(remote.snapshot)) : null;
    const local = checkRecords(localData());
    const sendLocal = async () => {
      checkLocal(local);
      await upload(local, remote.version);
      await remember(local);
    };
    if (!cloud) {
      if (baseline) throw new Error("تعذر العثور على نسخة الحساب. لم تُرفع بيانات جديدة.");
      return review("هذا الحساب فارغ. سيُرفع محتوى هذا الجهاز (" + summary(local) + ") مشفّراً، ثم تُرفع تعديلاته تلقائياً. تأكد من اختيار النسخة الصحيحة قبل الربط.", [
        ["ربط الجهاز ورفع النسخة", sendLocal],
      ]);
    }
    version = remote.version; account.version = version; saveAccount();
    if (sameData(local, cloud)) {
      if (!baseline || !sameData(baseline, local)) await remember(local);
      status("البيانات محدّثة", "ok"); return;
    }
    if (baseline && sameData(cloud, baseline)) return await sendLocal();
    const receive = async data => {
      const latest = await api("/api/data");
      if (latest.version !== remote.version) throw new Error("تغيّر الحساب. اضغط زامن الآن للمراجعة.");
      await applyData(data, local);
    };
    const text = "الجهاز: " + summary(local) + " • الحساب: " + summary(cloud) + ". ";
    if (baseline && sameData(local, baseline)) {
      return review(text + "وصل تعديل من الجهاز الآخر. احفظ أي عمل مفتوح قبل إعادة التحميل.", [
        ["تطبيق التحديث وإعادة التحميل", () => receive(cloud)],
      ]);
    }
    if (baseline) {
      const {merged, conflicts} = mergeThreeWay(baseline, local, cloud);
      if (!conflicts.length) {
        checkRecords(merged);
        return review(text + "تعديلات مختلفة على الجهازين. احفظ عملك قبل دمج النسختين وإعادة التحميل.", [
          ["دمج التعديلات وإعادة التحميل", async () => {
            checkLocal(local);
            await upload(merged, remote.version);
            // Do not advance the baseline until this device also has the merge.
            await applyData(merged, local);
          }],
        ]);
      }
    }
    review(text + (baseline ? "يوجد تعارض." : "هذه أول مزامنة.") +
      " لا يمكن الدمج تلقائياً. احتفظ بنسخة احتياطية من الجهازين أولاً. بعد الربط ستُرفع تعديلاتك تلقائياً.", [
      ["استبدال بيانات الجهاز بنسخة الحساب", async () => {
        if (!confirm("سيُستبدل محتوى الجهاز وتُعاد الصفحة. هل حفظت نسخة احتياطية؟")) return false;
        await receive(cloud);
      }],
      ["استبدال بيانات الحساب بنسخة الجهاز", async () => {
        if (!confirm("سيُستبدل محتوى الحساب على الأجهزة المرتبطة. هل حفظت نسخة احتياطية؟")) return false;
        await localPut("pre-upload-cloud:" + account.email, cloud);
        await sendLocal();
      }],
    ]);
  } catch (error) {
    if (error.code === "unauthorized") { logoutLocal(); status("انتهت الجلسة؛ سجّل الدخول من جديد", "error"); }
    else reportError(error);
  } finally { busy = false; }
};
const scheduleSync = (delay = 1400) => { clearTimeout(timer); if (account) timer = setTimeout(synchronize, delay); };
const logoutLocal = () => {
  paused = pending = false; lastMessage = lastKind = ""; clearTimeout(timer);
  if (account?.email) { localDelete("key:" + account.email); localDelete("baseline:" + account.email); }
  localStorage.removeItem(ACCOUNT_KEY); account = null; cryptoKey = null; baseline = null; version = 0; render();
};
const closeDialog = () => { dialog?.remove(); dialog = statusText = null; };
const openDialog = (message, actions) => {
  closeDialog();
  dialog = document.createElement("div"); dialog.className = "moallem-sync-shade";
  const card = document.createElement("section"); card.className = "moallem-sync-dialog"; card.dir = "rtl";
  const p = document.createElement("p"); p.textContent = message; card.append(p);
  for (const [label, action] of actions) {
    const b = document.createElement("button"); b.textContent = label; b.onclick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (await action() === false) return;
        pending = false;
        closeDialog();
      } catch (e) { paused = true; pending = false; reportError(e); closeDialog(); }
      finally { busy = false; }
    };
    card.append(b);
  }
  const cancel = document.createElement("button"); cancel.className = "secondary"; cancel.textContent = "لاحقًا"; cancel.onclick = () => {
    if (busy) return;
    paused = true; pending = false; closeDialog(); status("المزامنة معلّقة. اضغط زامن الآن للمراجعة.", "review");
  }; card.append(cancel);
  dialog.append(card); document.body.append(dialog);
};
const mountBanner = () => {
  const host = document.getElementById?.("moallem-sync-slot");
  if (banner && host) host.replaceChildren(banner);
  else if (banner && !document.getElementById) document.body.append(banner);
};
window.addEventListener("moallem:sync-ready", mountBanner);
const render = () => {
  if (!banner) {
    const style = document.createElement("style");
    style.textContent = `.moallem-sync-pill{white-space:nowrap;border:1px solid #ccd8e5;border-radius:999px;padding:8px 13px;background:#fff;color:#173b5b;font:600 13px Arial;box-shadow:0 3px 14px #18355022;cursor:pointer}.moallem-sync-shade{position:fixed;inset:0;z-index:10000;background:#07162588;display:grid;place-items:center;padding:18px}.moallem-sync-dialog{width:min(460px,100%);max-height:88dvh;overflow:auto;box-sizing:border-box;padding:22px;border-radius:18px;background:#fff;box-shadow:0 20px 80px #0004;color:#17324b;font:15px/1.7 Arial}.moallem-sync-dialog h2{margin:0 0 10px;font-size:21px}.moallem-sync-dialog label{display:block;margin:10px 0 4px}.moallem-sync-dialog input{box-sizing:border-box;width:100%;padding:11px;border:1px solid #cbd7e2;border-radius:9px;font:inherit}.moallem-sync-dialog button{display:block;width:100%;margin-top:9px;padding:11px;border:0;border-radius:9px;background:#1c5d82;color:#fff;font:inherit;font-weight:700;cursor:pointer}.moallem-sync-dialog button.secondary{background:#edf2f6;color:#24445e}.moallem-sync-dialog button:disabled{opacity:.6}.moallem-sync-dialog .hint{font-size:12px;color:#5b6c7b}.moallem-sync-dialog [data-kind=error]{color:#a32121}.moallem-sync-pill[data-kind=error]{color:#a32121;border-color:#efb8b8}.moallem-sync-pill[data-kind=offline]{color:#795c19}.moallem-sync-pill[data-kind=ok]{color:#246640}`;
    style.textContent += ".moallem-link{display:flex;align-items:center;gap:8px}.moallem-sync-pill[data-kind=review]{background:#fff5da;color:#875c0c}@media(max-width:520px){.moallem-link .net.on{display:none}.moallem-link{flex-direction:column;gap:2px}.moallem-link .net.off{padding:0 4px}}";
    document.head.append(style);
    banner = document.createElement("button"); banner.className = "moallem-sync-pill"; banner.onclick = openPanel; mountBanner();
  }
  if (account && navigator.onLine && lastMessage) return status(lastMessage, lastKind);
  banner.dataset.kind = account ? (navigator.onLine ? "ok" : "offline") : "";
  banner.textContent = account ? (navigator.onLine ? "معلّم • مزامنة" : "معلّم • دون إنترنت") : "مزامنة معلّم";
};
const openPanel = () => {
  if (pending || applying) return;
  closeDialog(); dialog = document.createElement("div"); dialog.className = "moallem-sync-shade";
  const card = document.createElement("section"); card.className = "moallem-sync-dialog"; card.dir = "rtl";
  const title = document.createElement("h2"); title.textContent = "مزامنة بيانات معلّم"; card.append(title);
  const intro = document.createElement("p");
  intro.textContent = account ? "الحساب: " + account.email :
    "سجّل الدخول بحسابك السابق. إن لم يكن لديك حساب، أنشئه على جهاز واحد فقط. المزامنة اختيارية؛ لا ترفع بيانات الطلاب دون إذن.";
  card.append(intro);
  statusText = document.createElement("p"); statusText.setAttribute("role","status");
  statusText.textContent = lastMessage; statusText.dataset.kind = lastKind; card.append(statusText);
  if (!account) {
    const emailLabel = document.createElement("label"); emailLabel.textContent = "البريد الإلكتروني"; card.append(emailLabel);
    const email = document.createElement("input"); email.type = "email"; email.autocomplete = "username"; email.placeholder = "name@example.com"; card.append(email);
    const pwLabel = document.createElement("label"); pwLabel.textContent = "كلمة المرور"; card.append(pwLabel);
    const password = document.createElement("input"); password.type = "password"; password.autocomplete = "current-password"; password.placeholder = "12 حرفًا على الأقل"; card.append(password);
    const hint = document.createElement("p"); hint.className = "hint"; hint.textContent = "البيانات تُشفّر على جهازك قبل الإرسال. استخدم الحساب نفسه على الجوال واللابتوب. كلمة المرور لا يمكن استعادتها؛ احتفظ بها."; card.append(hint);
    const submit = async (path) => {
      submitLogin.disabled = submitRegister.disabled = true; status("جارٍ الاتصال بالحساب…");
      try {
        const cleanEmail = email.value.trim().toLowerCase(), pass = password.value;
        if (!/^[^\s@]{1,80}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,40}$/.test(cleanEmail)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا.");
        if (pass.length < 12 || pass.length > 256) throw new Error("يجب أن تتكون كلمة المرور من 12 إلى 256 حرفًا.");
        if (!navigator.onLine) throw new Error("اتصل بالإنترنت لإعداد المزامنة أول مرة.");
        let result;
        try { result = await api(path, "POST", { email: cleanEmail, password: pass }, false); }
        catch (e) {
          if (path !== "/api/register" || e.code !== "account_exists") throw e;
          result = await api("/api/login", "POST", { email: cleanEmail, password: pass }, false);
        }
        if (!result.token || !result.encryptionSalt) throw new Error("تعذر التحقق من الحساب.");
        const key = await deriveKey(pass, result.encryptionSalt);
        if (dialog !== card.parentElement || !card.isConnected) return;
        await localPut("key:" + cleanEmail, key);
        version = 0; baseline = null; cryptoKey = key;
        localStorage.setItem(RESUMED, "yes");
        account = { email: cleanEmail, token: result.token, version };
        await localDelete("baseline:" + cleanEmail);
        saveAccount();
        closeDialog(); render(); await synchronize();
      } catch (e) {
        const message = e.code === "account_exists" ? "هذا البريد مسجل سابقًا. سجّل الدخول بكلمة المرور نفسها." :
          e.code === "invalid_credentials" ? (path === "/api/register" ? "تعذر إنشاء الحساب. تحقق من البريد وكلمة المرور (12 حرفًا على الأقل)." : "تعذر تسجيل الدخول؛ تحقق من البريد وكلمة المرور.") :
          e.code === "snapshot_too_large" ? "حجم البيانات كبير للمزامنة. أنشئ نسخة احتياطية للصور واحذف الصور الكبيرة ثم أعد المحاولة." : e.message;
        status(message, "error");
      }
      finally { submitLogin.disabled = submitRegister.disabled = false; }
    };
    const submitLogin = document.createElement("button"); submitLogin.textContent = "تسجيل الدخول"; submitLogin.onclick = () => submit("/api/login"); card.append(submitLogin);
    const submitRegister = document.createElement("button"); submitRegister.className = "secondary"; submitRegister.textContent = "إنشاء حساب جديد"; submitRegister.onclick = () => submit("/api/register"); card.append(submitRegister);
  } else {
    const syncButton = document.createElement("button"); syncButton.textContent = "زامن الآن"; syncButton.onclick = () => { if (busy) return; localStorage.setItem(RESUMED,"yes"); paused = false; closeDialog(); synchronize(); }; card.append(syncButton);
    const logoutButton = document.createElement("button"); logoutButton.className = "secondary"; logoutButton.textContent = "تسجيل الخروج من هذا الجهاز"; logoutButton.onclick = async () => { if (busy) return; busy = true; try { await api("/api/logout", "POST", {}); } catch {} finally { logoutLocal(); closeDialog(); busy = false; } }; card.append(logoutButton);
    const hint = document.createElement("p"); hint.className = "hint"; hint.textContent = "تُرفع تغييراتك تلقائياً بعد الربط. راجع التعديلات الواردة قبل تطبيقها. ملفات الكتب PDF تبقى على كل جهاز."; card.append(hint);
  }
  const close = document.createElement("button"); close.className = "secondary"; close.textContent = "إغلاق"; close.onclick = closeDialog; card.append(close);
  dialog.append(card); dialog.onclick = (e) => { if (e.target === dialog) closeDialog(); }; document.body.append(dialog);
};
const originalSetItem = Storage.prototype.setItem;
Storage.prototype.setItem = function(key, value) {
  originalSetItem.call(this, key, value);
  if (this === localStorage && String(key).startsWith(PREFIX) && !applying) scheduleSync();
};
const originalRemoveItem = Storage.prototype.removeItem;
Storage.prototype.removeItem = function(key) {
  originalRemoveItem.call(this, key);
  if (this === localStorage && String(key).startsWith(PREFIX) && !applying) scheduleSync();
};
window.addEventListener("storage", (event) => { if (event.key?.startsWith(PREFIX)) scheduleSync(250); });
window.addEventListener("online", () => { render(); scheduleSync(300); });
window.addEventListener("offline", render);
window.addEventListener("focus", () => scheduleSync(250));
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleSync(250); });
setInterval(() => { if (account && !document.hidden) synchronize(); }, 5000);
window.addEventListener("DOMContentLoaded", async () => {
  render();
  if (await restoreAccount()) {
    // An upgraded profile can already be signed in to a test account.
    // Wait for the teacher to verify the local records before sending anything.
    if (localStorage.getItem(RESUMED) !== "yes") {
      paused = true;
      status("تم إيقاف المزامنة مؤقتاً بعد التحديث. تحقّق من البيانات والحساب ثم اضغط زامن الآن لاستئنافها.", "review");
    } else { render(); if (navigator.onLine) synchronize(); }
  }
});
