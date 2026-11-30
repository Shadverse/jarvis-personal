import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { addUser, openStore } from "../auth.mjs";
import { amount, businessPeriod, dayLabel } from "../business-data.mjs";
import { businessIntent } from "../business-shared.mjs";
import { copyState } from "../release.mjs";

test("business inputs use exact minor units and explicit Persian reporting intents", () => {
  assert.equal(amount("۱۲٫۳۴", 2), 1234);
  assert.equal(amount("٠.٢٥", 2), 25);
  assert.equal(amount("1.25", 0), null);
  assert.equal(amount("1e5", 2), null);
  assert.equal(amount("2.999", 2), null);
  assert.equal(businessIntent("گزارش مالی هفتگی من"), "week");
  assert.equal(businessIntent("گزارش پروژه"), null);
  const yearly = businessPeriod("year", Date.UTC(2026,10,30));
  assert.equal((yearly.end - yearly.start) / 86400000, 365);
});

test("business ledger, exports, UI and snapshots are private and deterministic", { timeout: 65000 }, async t => {
  const state = await mkdtemp(join(tmpdir(),"jarvis-business-proof-"));
  const password = randomUUID();
  const db = openStore(state);
  for (const name of ["owner","other"]) await addUser(db,name,password,"creator");
  db.close();
  const socket = createServer().listen(0,"127.0.0.1");
  await once(socket,"listening");
  const port = socket.address().port;
  await new Promise(done => socket.close(done));
  const origin = "http://localhost:"+port;
  let python;
  try {
    python = execFileSync("python3",["-I","-c","import sys,openpyxl,fitz; print(sys.executable)"],{encoding:"utf8"}).trim();
  } catch {}
  if (process.env.JARVIS_LOCAL_TEST_REQUIRED === "1") assert.ok(python, "Excel and PDF dependencies required");
  const server = spawn(process.execPath,[new URL("../server.mjs",import.meta.url).pathname],{
    env:{ PATH:process.env.PATH, JARVIS_STATE:state,JARVIS_ORIGIN:origin,PORT:String(port),
      ...(python ? {JARVIS_DOCUMENT_PYTHON:python} : {}) },
  });
  const exited = once(server,"exit");
  t.after(async () => { server.kill(); await exited; await rm(state,{recursive:true,force:true}); });
  await Promise.race([once(server.stdout,"data"),exited.then(()=>assert.fail("Startup"))]);
  const guest = await fetch(origin+"/api/business");
  assert.equal(guest.status,401);
  async function session(name) {
    const login = await fetch(origin+"/api/login",{method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({name,password})});
    assert.equal(login.status,200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const { csrf } = await (await fetch(origin+"/api/session",{headers:{Cookie:cookie}})).json();
    return {
      get: (query="")=>fetch(origin+"/api/business"+query,{headers:{Cookie:cookie}}),
      post: (body, token=csrf)=>fetch(origin+"/api/business",{method:"POST",
        headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json","X-CSRF-Token":token},body:JSON.stringify(body)}),
    };
  }
  const owner = await session("owner"), other = await session("other");
  assert.equal((await owner.post({operation:"create",name:"Rejected",currency:"USD"},"wrong")).status,403);
  const create = async (name) => {
    const res = await owner.post({operation:"create",name,currency:"USD"});
    assert.equal(res.status,200);
    return (await res.json()).id;
  };
  const org = await create("شرکت آزمایشی"), second = await create("پروژهٔ شخصی");
  const date = dayLabel(Date.now());
  const fields = { org,date,title:"=synthetic()",amount:"12.34",kind:"income",operation:"entry" };
  assert.equal((await owner.post(fields)).status,200);
  assert.equal((await other.post({ ...fields, owner:1 })).status,404);
  assert.equal((await other.get("?org="+org+"&format=csv")).status,404);
  assert.deepEqual((await (await other.get()).json()).organizations,[]);
  const csv = (content) => ({ org, operation:"import", authorized:true, source:"accounting", format:"csv",content:Buffer.from(content).toString("base64") });
  const valid = csv("date,kind,amount,title\n"+date+",expense,1.23,Test expense\n"+date+",receivable,3.21,Open invoice");
  assert.equal((await owner.post({ ...valid, authorized:false })).status,400);
  assert.equal((await owner.post(valid)).status,200);
  assert.equal((await (await owner.post(valid)).json()).duplicate,true);
  assert.equal((await owner.post(csv("date,kind,amount,title\n"+date+",expense,1.01,Valid\n2026-02-30,expense,3.03,Invalid"))).status,400);
  const data = await (await owner.get("?org="+org)).json();
  assert.equal(data.method,"deterministic_ledger_v1");
  assert.equal(data.totals.profit,1111);
  assert.equal(data.totals.receivable,321);
  assert.equal(data.sources[0].imported,2);
  assert.equal((await (await owner.get("?org="+second)).json()).totals.income,0);
  const open = data.entries.find(row => row.kind === "receivable");
  assert.equal((await owner.post({ operation:"settle",org,id:open.id })).status,200);
  assert.equal((await (await owner.get("?org="+org)).json()).totals.receivable,0);
  const saved = await (await owner.post({ operation:"save",org,period:"week" })).json();
  assert.ok(saved.saved);
  assert.equal((await (await owner.get("?org="+org+"&snapshot="+saved.saved)).json()).period.period,"week");
  assert.equal((await other.get("?org="+org+"&snapshot="+saved.saved)).status,404);
  assert.equal((await owner.post({ operation:"schedule",org,period:"week" })).status,200);
  assert.ok((await (await owner.get("?org="+org)).json()).schedule.due);
  const scheduled = openStore(state);
  scheduled.prepare("UPDATE business_schedules SET due=? WHERE org=?").run(Date.now()-1000, org);
  scheduled.close();
  const deadline = Date.now()+20000;
  let ran;
  do {
    ran = await (await owner.get("?org="+org)).json();
    if (ran.history.length === 2) break;
    await new Promise(resolve => setTimeout(resolve,250));
  } while (Date.now() < deadline);
  assert.equal(ran.history.length,2);
  assert.ok(ran.schedule.due > deadline);
  assert.equal((await owner.post({ operation:"cancel-schedule",org })).status,200);
  assert.equal((await owner.post({ operation:"tick" })).status,400);
  const exportCsv = await owner.get("?org="+org+"&format=csv");
  assert.match(exportCsv.headers.get("content-disposition"),/attachment/u);
  assert.match(await exportCsv.text(),/'=synthetic/u);
  if (python) {
    const input = execFileSync(python,["-I","-c",`import io,sys,openpyxl
b=openpyxl.Workbook(); s=b.active
s.append(["date","kind","amount","title"]);s.append(["${date}","activity",23,"Field work"])
o=io.BytesIO();b.save(o);sys.stdout.buffer.write(o.getvalue())`]);
    assert.equal((await owner.post({ org,operation:"import",authorized:true,source:"spreadsheet",format:"xlsx",
      content:input.toString("base64") })).status,200);
    for (const [format, prefix] of [["xlsx","PK"],["pdf","%PDF"]]) {
      const response = await owner.get("?org="+org+"&format="+format);
      assert.equal(response.status,200);
      assert.ok(Buffer.from(await response.arrayBuffer()).toString("ascii",0,prefix.length) === prefix);
    }
  }

  const backup = join(state,"snapshot"), restored = join(state,"restored");
  await copyState(state,backup);
  await copyState(backup,restored,true);
  const recovered = openStore(restored);
  try {
    assert.equal(recovered.prepare("SELECT COUNT(*) AS n FROM business_history WHERE org=?").get(org).n,2);
    assert.equal(recovered.prepare("SELECT COUNT(*) AS n FROM business_entries WHERE org=?").get(org).n,python ? 4 : 3);
    assert.equal(recovered.prepare("SELECT COUNT(*) AS n FROM sessions").get().n,0);
  } finally {
    recovered.close();
  }

  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM ?? "/usr/bin/chromium",
    args:["--enable-unsafe-swiftshader"] });
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", err=>errors.push(err.message));
  await page.goto(origin+"/login");
  await page.locator("#auth [name=name]").fill("owner");
  await page.locator("#auth [name=password]").fill(password);
  await page.locator("#auth [type=submit]").click();
  await page.locator("#draft").fill("گزارش مالی هفتگی من");
  await page.locator("#conversation button[type=submit]").click();
  await page.getByRole("heading",{name:"مدیریت کسب‌وکار"}).waitFor();
  await page.locator("select[name=org]").selectOption(org);
  await page.getByRole("heading",{name:"گزارش مالی و عملیاتی"}).waitFor();
  assert.equal(await page.locator("#business-pick [name=period]").inputValue(),"week");
  assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  if (process.env.JARVIS_BUSINESS_CAPTURE)
    await page.screenshot({ path:process.env.JARVIS_BUSINESS_CAPTURE, fullPage:false });
  if (process.env.JARVIS_BUSINESS_DESKTOP_CAPTURE) {
    const desktop = await browser.newPage({ viewport:{width:1440,height:900}, reducedMotion:"reduce" });
    await desktop.context().addCookies(await page.context().cookies());
    await desktop.goto(origin + "/");
    await desktop.locator("#product-navigation [data-action=business]").click();
    await desktop.locator("select[name=org]").selectOption(org);
    await desktop.getByRole("heading",{name:"گزارش مالی و عملیاتی"}).waitFor();
    await desktop.screenshot({ path:process.env.JARVIS_BUSINESS_DESKTOP_CAPTURE });
  }
});
