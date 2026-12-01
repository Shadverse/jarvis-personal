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
import { openActions } from "../actions.mjs";
import { addUser, invite, openStore } from "../auth.mjs";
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

test("business ledger, exports, UI and snapshots are private and deterministic", { timeout: 85000 }, async t => {
  const state = await mkdtemp(join(tmpdir(),"jarvis-business-proof-"));
  const password = randomUUID();
  const db = openStore(state);
  await addUser(db,"owner",password,"creator");
  assert.ok(await addUser(db,"other",password,"member",invite(db)));
  const projectOwner = db.prepare("SELECT id FROM users WHERE name='owner'").get().id;
  const actions = openActions(db);
  const { project } = actions.execute(projectOwner,{action:"project.create",input:{name:"گزارش عملیات"}});
  actions.execute(projectOwner,{action:"task.create",input:{projectId:project.id,title:"بررسی گزارش"}});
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
  const org = await create("کسب‌وکار آزمایشی"), second = await create("پروژهٔ شخصی");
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

  for (const [days, income, expense] of [[0,"1856","780"],[1,"1062","680"],[2,"1436","860"],[3,"780","369"],[4,"1120","950"],[5,"926","530"],[6,"510","620"],[8,"7750","1000"]]) {
    const timestamp = dayLabel(Date.now()-days*86400000);
    for (const [kind, amount, title] of [["income",income,"درآمد عملیات"],["expense",expense,"هزینهٔ عملیات"]]) {
      assert.equal((await owner.post({ ...fields,date:timestamp,kind,amount,title })).status,200);
    }
  }
  assert.equal((await owner.post({operation:"project",org,project:project.id})).status,200);
  assert.equal((await owner.post({operation:"kpi",org,name:"سقف هزینه",metric:"expense",goal:430000})).status,200);
  assert.equal((await other.get()).status,200);
  assert.equal((await other.post({operation:"schedule",org,period:"day"})).status,403);

  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM ?? "/usr/bin/chromium",
    args:["--enable-unsafe-swiftshader"] });
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", err=>errors.push(err.message));
  await page.addInitScript(() => {
    const track = { stop() {} };
    navigator.mediaDevices.getUserMedia = async () => ({ getAudioTracks: () => [track], getTracks: () => [track] });
    window.SpeechRecognition = class {
      processLocally = false;
      static async available({langs,processLocally}) {
        if (langs[0] !== "fa-IR" || !processLocally) throw Error("Expected on-device Persian recognition");
        return "available";
      }
      start() { this.onspeechend(); }
      stop() {
        this.onresult({results:[Object.assign([{transcript:"گزارش مالی ماهانه"}],{isFinal:true})]});
      }
      abort() {}
    };
  });
  const chat = [];
  page.on("request",request => { if (new URL(request.url()).pathname === "/api/chat") chat.push(request.url()); });
  await page.goto(origin+"/login");
  await page.locator("#auth [name=name]").fill("owner");
  await page.locator("#auth [name=password]").fill(password);
  await page.locator("#auth [type=submit]").click();
  await page.locator("#draft").fill("گزارش مالی هفتگی من");
  await page.locator("#conversation button[type=submit]").click();
  await page.getByRole("heading",{name:"مدیریت کسب‌وکار"}).waitFor();
  await page.locator("#business-context > summary").click();
  await page.locator("select[name=org]").selectOption(org);
  await page.locator(".business-chart svg circle").first().waitFor();
  const portraitBox = await page.locator(".business-command .portrait").boundingBox();
  const controlsBox = await page.locator("#business-command").boundingBox();
  assert.ok(portraitBox.width / portraitBox.height > .8 && portraitBox.width <= portraitBox.height);
  assert.ok(controlsBox.y >= portraitBox.y + portraitBox.height ||
    controlsBox.x >= portraitBox.x + portraitBox.width || portraitBox.x >= controlsBox.x + controlsBox.width,
    "the portrait must not cover the command input");
  await page.locator("#business-context > summary").click();
  if (process.env.JARVIS_BUSINESS_CAPTURE) {
    await page.evaluate(() => scrollTo(0,0));
    await page.screenshot({ path:process.env.JARVIS_BUSINESS_CAPTURE, fullPage:true });
  }
  const command = page.locator("#business-command");
  await page.locator("#business-draft").fill("گزارش مالی روزانه");
  await command.getByRole("button").click();
  await page.waitForFunction(() => document.querySelector("#business-pick [name=period]")?.value === "day" &&
    Boolean(document.querySelector(".business-chart")));
  await page.locator(".business-command [data-action=mic]").click();
  await page.waitForFunction(() => document.querySelector("#business-pick [name=period]")?.value === "month" &&
    Boolean(document.querySelector(".business-chart")));
  assert.equal(chat.length,0);
  await page.locator("#business-draft").fill("گزارش مالی هفتگی من");
  await command.getByRole("button").click();
  await page.locator(".business-chart svg circle").first().waitFor();
  await page.locator("[data-action=business-jump-reports]").click();
  await page.getByRole("heading",{name:"گزارش مالی و عملیاتی"}).waitFor();
  assert.ok(await page.getByRole("link",{name:"CSV",exact:true}).isVisible());
  await page.locator("#business-reports summary").click();
  await page.locator("[data-action=business-jump-sources]").click();
  assert.ok(await page.locator("#business-sources input[type=file]").isVisible());
  await page.locator("#business-sources summary").click();
  assert.equal(await page.locator("#business-pick [name=period]").inputValue(),"week");
  assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  const weekly = await (await owner.get("?org="+org+"&period=week")).json();
  await page.locator("[data-action=business-entry-income]").click();
  const ledger = page.locator("#business-ledger [data-business-operation=entry]");
  assert.equal(await ledger.locator("[name=kind]").inputValue(),"income");
  await ledger.locator("[name=amount]").fill("7.25");
  await ledger.locator("[name=title]").fill("درآمد آزمایشی ثبت سریع");
  const dateDisclosure = ledger.locator(".business-entry-date");
  const dateField = dateDisclosure.locator("input");
  const defaultDate = await dateField.inputValue();
  await dateDisclosure.locator("summary").click();
  await dateField.fill("");
  await dateDisclosure.locator("summary").click();
  await ledger.locator("[type=submit]").click();
  assert.ok(await dateField.isVisible(), "an invalid transaction date reopens its disclosure");
  await dateField.fill(defaultDate);
  await ledger.locator("[type=submit]").click();
  await page.getByText("ثبت شد. گزارش به‌روز شد.",{exact:true}).waitFor();
  const refreshed = await (await owner.get("?org="+org+"&period=week")).json();
  assert.equal(refreshed.totals.income,weekly.totals.income+725);
  assert.equal(refreshed.totals.profit,weekly.totals.profit+725);
  if (process.env.JARVIS_BUSINESS_DESKTOP_CAPTURE) {
    const desktop = await browser.newPage({ viewport:{width:1440,height:900}, reducedMotion:"reduce" });
    await desktop.context().addCookies(await page.context().cookies());
    await desktop.goto(origin + "/");
    await desktop.locator("#product-navigation [data-action=business]").click();
    await desktop.locator("#business-context > summary").click();
    await desktop.locator("select[name=org]").selectOption(org);
    await desktop.locator("#business-pick [name=period]").selectOption("week");
    await desktop.locator(".business-chart").waitFor();
    await desktop.locator("#business-context > summary").click();
    assert.ok(await desktop.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await desktop.screenshot({ path:process.env.JARVIS_BUSINESS_DESKTOP_CAPTURE });
  }
});
