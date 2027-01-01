// Two independent devices drive the real sync panel, storage hooks and worker.
// The DOM, storage backends and network are replaced with in-memory doubles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import worker, {SyncAccount} from "../cloudflare-sync/worker.js";
import * as reconcile from "../src/sync-reconcile.js";

const source=readFileSync(new URL("../src/cloud-sync.js",import.meta.url),"utf8")
  .replace(/^import .*;/,"").replace("import.meta.env.VITE_SYNC_API_URL",'"https://mock.invalid"');
const storage = new Map();
const server = new SyncAccount({storage:{
  get:key=>storage.get(key), put:(key,v)=>storage.set(key,v), delete:key=>storage.delete(key)
}});
const env={SYNC_STORE:{idFromName:k=>k,get:()=>server}};
function device(mark) {
  class Storage extends Map {
    key(i){return Array.from(this.keys())[i]}
    get length(){return this.size}
    getItem(k){return this.get(k)??null}
    setItem(k,v){this.set(k,String(v))}
    removeItem(k){this.delete(k)}
  }
  class Element {
    children=[]; dataset={}; setAttribute(){}
    append(child){this.children.push(child);child.parentElement=this;child.isConnected=true}
    remove(){this.parentElement.children=this.parentElement.children.filter(x=>x!==this);this.isConnected=false}
    get all(){return [this,...this.children.flatMap(c=>c.all)]}
  }
  const localStorage=new Storage(), db=new Map();
  const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess?.());return r};
  const indexedDB={open:()=>request({transaction(){
    const tx={objectStore:()=>({
      put:(v,k)=>request(db.set(k,v)),get:k=>request(db.get(k)),delete:k=>request(db.delete(k))
    })};
    queueMicrotask(()=>tx.oncomplete?.());
    return tx;
  }})};
  localStorage.setItem("m2_students",'[{"id":1}]');
  const edit=n=>localStorage.setItem("m2_gradebooks",JSON.stringify({demo:{marks:{"1":{q:n}}}}));
  edit(mark);
  const body=new Element();
  const context=vm.createContext({
    ...reconcile,TextEncoder,TextDecoder,AbortController,crypto,atob,btoa,
    localStorage,Storage,indexedDB,document:{head:new Element(),body,createElement:()=>new Element(),addEventListener(){}},
    navigator:{onLine:true},window:{addEventListener(){}},location:{reload(){queueMicrotask(()=>vm.runInContext('applying=false',context))}},
    setTimeout(){},clearTimeout(){},setInterval(){},confirm:()=>true,
    fetch:async(url,opts)=>worker.fetch(new Request(url,opts),env),
  });
  const run=cmd=>vm.runInContext(cmd,context);
  run(source+"\nrender();");
  const click=label=>{
    const el=body.all.find(e=>e.textContent===label);
    assert.ok(el,label+" / "+body.all.map(e=>e.textContent).join(" | "));
    return el.onclick();
  };
  const login=async(reg)=>{
    click("مزامنة معلّم");
    body.all.find(e=>e.type==="email").value="test@example.invalid";
    body.all.find(e=>e.type==="password").value="only-synthetic-records";
    await click(reg?"إنشاء حساب جديد":"تسجيل الدخول");
  };
  return {click,login,edit,localStorage,run,sync:()=>run('synchronize()'),
    mark:()=>JSON.parse(localStorage.getItem('m2_gradebooks')).demo.marks['1'].q};
}

test("phone → laptop → phone, offline merge, stale review and conflict deferral",async()=>{
  const a=device(87.5), b=device(0);
  await a.login(true);
  assert.equal(storage.get("snapshot"),undefined);
  await a.click("ربط الجهاز ورفع النسخة");
  await b.login(false);
  await b.click("استبدال بيانات الجهاز بنسخة الحساب");
  assert.equal(b.mark(),87.5);
  b.edit(88); await b.sync(); await a.sync();
  await a.click("تطبيق التحديث وإعادة التحميل");
  assert.equal(a.mark(),88);
  a.run("navigator.onLine=false");
  a.edit(89);await a.sync();
  b.localStorage.setItem("m2_subject_teachers",'{"demo":"sample"}');
  await b.sync();
  a.run("navigator.onLine=true"); await a.sync();
  await a.click("دمج التعديلات وإعادة التحميل");
  assert.equal(a.mark(),89);
  assert.equal(a.localStorage.getItem('m2_subject_teachers'),'{"demo":"sample"}');
  await a.sync(); await b.sync();await b.click("تطبيق التحديث وإعادة التحميل");
  assert.equal(b.mark(),89);
  a.edit(92);b.edit(95);await b.sync();await a.sync();
  await a.click("لاحقًا");await a.sync();
  assert.equal(a.mark(),92);assert.equal(b.mark(),95);
  a.run("paused=false");await a.sync();
  a.edit(93);await a.click("استبدال بيانات الجهاز بنسخة الحساب");
  assert.equal(a.mark(),93);
});
