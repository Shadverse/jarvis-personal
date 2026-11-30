import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { addUser, invite, openStore } from "../auth.mjs";
import { openActions } from "../actions.mjs";
import { openConversations } from "../conversations.mjs";
import { routes } from "../routes.mjs";

const output = resolve(process.argv[2]);
await mkdir(output,{recursive:true});
const strict = process.argv.includes("--strict");
const selectedWidth = Number(process.env.JARVIS_REVIEW_WIDTH);
const geometryOnly = process.argv.includes("--geometry-only");
const importOnly = process.argv.includes("--business-import-only");
const extended = process.argv.includes("--extended-states");
const state = await mkdtemp(join(tmpdir(),"jarvis-layout-review-"));
const password = randomUUID();
const account = "layout-creator";
const db = openStore(state);
await addUser(db,account,password,"creator");
const owner = db.prepare("SELECT id FROM users WHERE name=?").get(account).id;
const actions = openActions(db);
const { project } = actions.execute(owner,{action:"project.create",input:{name:"پروژهٔ آزمایشی"}});
actions.execute(owner,{action:"task.create",input:{projectId:project.id,title:"بازبینی گزارش"}});
if (extended) await addUser(db,"layout-member",randomUUID(),"member",invite(db));
if (geometryOnly || extended) {
  const history = openConversations(db);
  for (let i = 1; i <= 8; i++) history.record(owner,`پرسش آزمایشی شمارهٔ ${i}`, "پاسخ آزمایشی ذخیره شده است.");
}
db.close();
const reserve = createServer().listen(0,"127.0.0.1");
await once(reserve,"listening");
const origin = "http://localhost:"+reserve.address().port;
await new Promise(done=>reserve.close(done));
const app = spawn(process.execPath,[new URL("../server.mjs",import.meta.url).pathname],{
  env:{PATH:process.env.PATH, JARVIS_ORIGIN:origin, PORT:new URL(origin).port,JARVIS_STATE:state,JARVIS_SESSION_ADMIN:account},
});
const exited = once(app,"exit");
let browser;
const report = [];
try {
  await Promise.race([once(app.stdout,"data"),exited.then(()=>assert.fail("Product startup"))]);
  browser = await chromium.launch({executablePath:process.env.CHROMIUM ?? "/usr/bin/chromium",
    args:geometryOnly ? ["--disable-webgl"] : ["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
  const profiles = [[320,700],[375,812],[390,844],[430,932],[768,1024],[1440,900]];
  for (const [width,height] of profiles) {
    if (selectedWidth && selectedWidth !== width) continue;
    if (extended && width !== 320 && width !== 1440) continue;
    const context = await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<1000,reducedMotion:"reduce"});
    const page = await context.newPage();
    const errors = [];
    const dir = join(output,String(width));
    await mkdir(dir,{recursive:true});
    page.on("pageerror",error=>errors.push(error.message));
    async function capture(name) {
      if (importOnly && name !== "business-import") return;
      if (extended && !["populated-chat","admin-users"].includes(name)) return;
      if (!geometryOnly) await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.allSettled([...document.querySelectorAll(".dna-room img,.xvi-environment")].map(img=>img.decode()));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      });
      const metrics = await page.evaluate(expectedWidth=>{
        const root = document.documentElement;
        const visible = node => {
          if (!node.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true})) return false;
          const disclosure = node.closest("details:not([open])");
          return !disclosure || node.closest("summary")?.parentElement === disclosure;
        };
        const scrolls = [...document.querySelectorAll(".product-shell, main, main *, #product-navigation, #guest-auth")].filter(node=>{
          const css=getComputedStyle(node);
          return !node.matches("textarea,select,input") && node.clientHeight>0 && /^(auto|scroll)$/u.test(css.overflowY)
            && node.scrollHeight>node.clientHeight+2 && !node.hidden && visible(node);
        }).map(node=>node.id || node.className);
        const clipped = [...document.querySelectorAll("main button,main input,main select,#product-navigation button")].filter(node=>{
          const rect=node.getBoundingClientRect();
          if (rect.width===0 || rect.height===0 || !visible(node)) return false;
          return rect.left < -1 || rect.right > expectedWidth+1;
        }).map(node=>node.dataset.action || node.id || node.name || node.textContent.trim());
        return {width:innerWidth, scrollWidth:root.scrollWidth, scrolls,clipped,lang:root.lang,dir:root.dir};
      },width);
      report.push({name,viewport:width,...metrics});
      if (!geometryOnly) await page.screenshot({path:join(dir,name+".png"),animations:"disabled"});
    }
    await page.goto(origin+"/?lang=fa");
    await page.locator(".guest-hero").waitFor();
    await capture("guest");
    await page.locator(".top [data-action=guest-signin]").click();
    await page.locator("#guest-auth").waitFor();
    await capture("guest-gate");
    await page.goto(origin+"/login?lang=fa");
    await page.locator("#auth").waitFor();
    await capture("login");
    await page.locator('[data-action=activation]').click();
    await capture("activation");
    await page.locator('[data-action=auth-back]').click();
    await page.locator('[data-action=recovery]').click();
    await capture("recovery");
    await page.locator('[data-action=auth-back]').click();
    await page.locator("#auth [name=name]").fill(account);
    await page.locator("#auth [name=password]").fill(password);
    await page.locator("#auth [type=submit]").click();
    await page.locator(".product-shell").waitFor();
    const session = await (await page.request.get(origin+"/api/session")).json();
    async function post(resource,data) {
      const result=await page.request.post(origin+"/api/"+resource,{data,headers:{Origin:origin,"X-CSRF-Token":session.csrf}});
      assert.ok(result.ok(),resource+" "+result.status());
      return result.json();
    }
    if (width === (selectedWidth || profiles[0][0])) {
      const {id}=await post("business",{operation:"create",name:"کسب‌وکار نمونه",currency:"IRR"});
      for (const [days,kind,amount] of [[0,"income","18500000"],[1,"expense","5250000"],[2,"income","12000000"]])
        await post("business",{operation:"entry",org:id,kind,amount,date:new Date(Date.now()-days*86400000).toISOString().slice(0,10),title:"تراکنش آزمایشی"});
      await post("business",{operation:"project",org:id,project:project.id});
      await post("meetings",{operation:"create",title:"جلسهٔ آزمایشی",mode:"observer",project:project.id,participants:1,retention:7});
    }
    await capture("main");
    if (width<=1050) await page.locator(".xvi-top .mobilemenu").click();
    await capture("navigation");
    if (width<=1050) await page.keyboard.press("Escape");
    await page.locator(".xvi-top-chat").click();
    if (geometryOnly || extended) await page.locator(".orbit-message-scroll .turn").last().waitFor();
    await page.locator("#draft").scrollIntoViewIfNeeded();
    if (strict && width > 1050) {
      assert.ok(await page.locator("#product-navigation nav button").evaluateAll(items=>items.some(item=>{
        const {top,bottom}=item.getBoundingClientRect();
        return top>=0 && bottom<=innerHeight;
      })), "Desktop navigation must stay reachable after scrolling to the composer");
    }
    await capture(extended ? "populated-chat" : "composer");
    const navigation = await page.locator("#product-navigation nav button").evaluateAll(items=>items.map(item=>item.dataset.action));
    for (const [id,route] of Object.entries(routes)) {
      if (id==="main" || (importOnly && id!=="business") || (extended && id!=="admin")) continue;
      await page.goto(origin+"/?view="+id+"&lang=fa");
      await page.locator('.product-shell[data-page="'+(route.tab?"workspace":id)+'"]').waitFor();
      if (route.tab) assert.equal(await page.locator(".product-shell").getAttribute("data-workspace"),route.tab);
      assert.deepEqual(await page.locator("#product-navigation nav button").evaluateAll(items=>items.map(item=>item.dataset.action)),navigation,id);
      if (id==="admin") await page.locator("#admin-overview").waitFor();
      if (id==="business") await page.locator(".business-chart").waitFor();
      await capture(id);
      if (extended && id==="admin") {
        await page.getByText("layout-member",{exact:true}).waitFor();
        await page.locator("#admin-users").evaluate(section=>section.scrollIntoView({block:"start"}));
        await capture("admin-users");
      }
      if (id==="business") {
        await page.locator("[data-action=business-entry-income]").click();
        await capture("business-entry");
        await page.locator("[data-action=business-jump-reports]").click();
        await capture("business-reports");
        await page.locator("[data-action=business-jump-sources]").click();
        await capture("business-import");
      }
    }
    assert.deepEqual(errors,[],width+" browser errors");
    await context.close();
    await writeFile(join(dir,"geometry.json"),JSON.stringify(report.filter(item=>item.viewport===width),null,2));
    console.log(width+" captured");
  }
  await writeFile(join(output,"geometry.json"),JSON.stringify(report,null,2));
  if (strict) for (const item of report) {
    assert.equal(item.dir,"rtl",JSON.stringify(item));
    assert.equal(item.width,item.viewport,JSON.stringify(item));
    assert.ok(item.scrollWidth<=item.viewport+1,JSON.stringify(item));
    assert.deepEqual(item.clipped,[],JSON.stringify(item));
    assert.ok(item.scrolls.every(value=>["product-navigation","guest-auth"].includes(value)),JSON.stringify(item));
  }
} finally {
  await browser?.close();
  app.kill();
  await exited;
  await rm(state,{recursive:true,force:true});
}
