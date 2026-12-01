import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
await mkdir("dist", { recursive: true });
let sourceCommit = process.env.JARVIS_SOURCE_COMMIT;
if (sourceCommit === undefined) {
  try {
    sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {}
}
if (sourceCommit && !/^[0-9a-f]{40}$/u.test(sourceCommit)) throw Error("Invalid source commit.");
await writeFile("dist/guide-version.json", JSON.stringify({ sourceCommit: sourceCommit || null }));

for (const asset of [
  "sw.js",
  "fonts",
  "icon-192.png",
  "icon-512.png",
  "app.webmanifest",
  "index.html",
  "OpenClaw-LICENSE.txt",
  "Orbit-OS-LICENSE.txt",
  "Nexus-LICENSE.txt",
  "identity/MakeHuman-CC0.txt",
  "identity/VOICE-NOTICES.txt",
  "identity/voice-capture.js",
  "art/assistant",
])
  await cp("web/" + asset, "dist/" + asset, { recursive: true });
await build({
  absWorkingDir: process.cwd(),
  entryPoints: ["web/app.js", "web/style.css"],
  outdir: "dist",
  bundle: true,
  minify: true,
  format: "iife",
  loader: {
    ".woff2": "file",
    ".webp": "dataurl",
    ".png": "dataurl",
    ".points": "binary",
    ".mesh": "binary",
    ".mp3": "binary",
  },
  assetNames: "assets/[name]",
  plugins: [{
    name: "sample-robot-buffer",
    setup(builder) {
      builder.onLoad({ filter: /[\\/]robot\.points$/ }, async ({ path }) => {
        const source = await readFile(path);
        const stride = 10;
        if (source.length % stride !== 0) throw Error("Invalid robot point buffer.");
        const subset = Buffer.alloc(source.length);
        let length = 0;
        for (let offset = 0; offset < source.length; offset += stride) {
          const index = offset / stride;
          if (index % 3 === 1 && source[offset + 9] !== 255) continue;
          source.copy(subset, length, offset, offset + stride);
          length += stride;
        }
        return { contents: subset.subarray(0, length), loader: "binary" };
      });
    },
  }],
});
let css = await readFile("dist/style.css", "utf8");
for (const name of ["vazirmatn.woff2", "space-grotesk-latin.woff2"]) {
  const file = "./assets/" + name;
  const mime = "font/woff2";
  css = css.replaceAll(
    file,
    "data:" + mime + ";base64," + (await readFile("dist/" + file)).toString("base64"),
  );
}
const fontLicenses = (
  await Promise.all(
    ["Vazirmatn-LICENSE.txt", "space-grotesk-OFL.txt"].map((name) =>
      readFile("web/fonts/" + name, "utf8"),
    ),
  )
).join("\n");
const voiceLicense = await readFile("web/identity/VOICE-NOTICES.txt", "utf8");
const sourceLicenses = await Promise.all(["Orbit-OS-LICENSE.txt", "Nexus-LICENSE.txt"].map((name) =>
  readFile("web/" + name, "utf8"),
));
const html = (await readFile("web/index.html", "utf8"))
  .replace("<html lang", "<html data-standalone lang")
  .replace('<link rel="stylesheet" href="./style.css">', () => "<style>" + css + "</style>");
function inlineJs(source) {
  return source.replaceAll("</script", "<\\/script");
}
const logo = "data:image/png;base64," + (await readFile("web/icon-192.png")).toString("base64");
const license =
  "data:text/plain;charset=utf-8," +
  encodeURIComponent(await readFile("web/OpenClaw-LICENSE.txt", "utf8"));
const js = (await readFile("dist/app.js", "utf8"))
  .replaceAll("./icon-192.png", logo)
  .replaceAll("./OpenClaw-LICENSE.txt", license)
  .replaceAll("./identity/VOICE-NOTICES.txt", "data:text/plain;charset=utf-8," + encodeURIComponent(voiceLicense));
const standaloneJs = await Promise.all(["robot", "tehran"].map(async (name) => [
  "./art/assistant/" + name + ".webp",
  "data:image/webp;base64," + (await readFile("dist/art/assistant/" + name + ".webp")).toString("base64"),
])).then((assets) => assets.reduce((source, [path, data]) => source.replaceAll(path, data), js));
await writeFile(
  "dist/review.html",
  html
    .replaceAll("./icon-192.png", logo)
    .replace(
      "</head>",
      () =>
        "<script type='text/plain' id='font-licenses'>" +
        fontLicenses +
        "</script><script type='text/plain' id='voice-license'>" +
        voiceLicense +
        "</script><script type='text/plain' id='source-ui-licenses'>" +
        sourceLicenses.join("\n") +
        "</script></head>",
    )
    .replace('<link rel="manifest" href="./app.webmanifest">', "")
    .replace(
      '<script type="module" src="./app.js"></script>',
      () => "<script>" + inlineJs(standaloneJs) + "</script>",
    ),
);
