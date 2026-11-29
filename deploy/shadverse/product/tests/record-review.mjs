import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { recordCompositor } from "./review-capture.mjs";

const requireUi = createRequire(new URL("../../../../ui/package.json", import.meta.url));
const browser = await requireUi("playwright").chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const output = process.argv[2] ?? fileURLToPath(new URL("../review/living-identity.mp4", import.meta.url));
try {
  const width = Number(process.argv[3] ?? 390);
  const height = Number(process.argv[4] ?? 844);
  const mobile = width <= 720;
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    deviceScaleFactor: 1 });
  await page.goto("http://localhost:3000/review");
  await page.locator("[data-action=review]").click();
  await page.locator(".voicebtn").click();
  await page.locator(".voice-stage .portrait[data-points]").waitFor();
  const result = await recordCompositor(page, output, async () => {
    for (const name of ["idle", "listening", "thinking", "speaking", "idle"]) {
      await page.locator("[data-action=demo-" + name + "]").click();
      await page.waitForTimeout(1150);
    }
    await page.locator("[data-action=sample]").click();
    await page.waitForFunction(() => Number(document.querySelector(".portrait")?.dataset.amplitude) > .005);
    await page.waitForTimeout(900);
  });
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
