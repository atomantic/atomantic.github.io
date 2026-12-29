// Rebuilds the press kit (assets/press/) from the catalog, statement.html and the kit's own pictures.
// Not part of the deploy: run it by hand after adding a video, then commit assets/press/.
//
//   node tools/press-kit.mjs                  refresh the texts and PDF, keep the pictures
//   node tools/press-kit.mjs <folder>         also add pictures: <folder>/stills/<slug>-1.jpg
//                                             (the lead still), -2.jpg...
//
// Needs Playwright (for the PDF), ImageMagick's `convert`, `zip` and `unzip`.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PRESS = join(ROOT, "assets/press");
const ZIP = join(PRESS, "adam-eivy-press-kit.zip");
const PDF = "adam-eivy-press-kit.pdf";
const SITE = "https://adameivy.com";
const EMAIL = "atomantic@gmail.com";
// Lead stills shown on statement.html, each also downloadable at full size.
const ON_PAGE = [...readFileSync(join(ROOT, "statement.html"), "utf8").matchAll(/href="assets\/press\/([a-z0-9-]+)-1\.jpg"/g)].map((m) => m[1]);

const { videos, startHere } = JSON.parse(readFileSync(join(ROOT, "data/videos.json"), "utf8"));
const statementPage = readFileSync(join(ROOT, "statement.html"), "utf8");

// ---------- Words, all taken from the site ----------
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const section = (id) => {
  const m = statementPage.match(new RegExp(`aria-labelledby="${id}"[\\s\\S]*?</section>`));
  if (!m) throw new Error(`statement.html has no ${id} section`);
  return [...m[0].matchAll(/<p>([\s\S]*?)<\/p>/g)].map((p) => plain(p[1]));
};
const statement = section("st-label");
const longBio = section("bio-label").join("\n\n");
const mediumBio = section("press-label")[0];
const shortBio = "Adam Eivy is a Seattle artist and technologist who writes original songs and directs the music videos for them.";

const isMusic = (v) => (v.type || "music-video") === "music-video";
const kind = (v) => ({ series: "TV series", "short-film": "Short film" })[v.type] || "Music video";
const credits = (v) => v.credits || (isMusic(v) ? "Directed by Adam Eivy. Music by atomantic." : "");
const released = (v) =>
  v.date ? new Date(v.date + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" }) : String(v.year);
function blurb(v) {
  const text = (v.description || "").replace(/\s+/g, " ").trim();
  if (text.length <= 230) return text;
  return startHere.find((s) => s.slug === v.slug)?.note || text.split(/(?<=[.?]) /)[0];
}
const projects = [...videos.filter((v) => !isMusic(v)), ...videos.filter(isMusic)];

// ---------- Collect the pictures ----------
const work = mkdtempSync(join(tmpdir(), "press-kit-"));
const kit = join(work, "adam-eivy-press-kit");
mkdirSync(kit);
if (existsSync(ZIP)) execFileSync("unzip", ["-q", ZIP, "-d", work]);
const added = process.argv[2];
if (added) {
  cpSync(join(added, "stills"), join(kit, "stills"), { recursive: true });
}
// The headshot is the one on the statement page.
rmSync(join(kit, "headshots"), { recursive: true, force: true });
cpSync(join(ROOT, "assets/adam-eivy.jpg"), join(kit, "adam-eivy-headshot.jpg"));
const stills = readdirSync(join(kit, "stills")).sort();
const missing = projects.filter((v) => !stills.includes(`${v.slug}-1.jpg`)).map((v) => v.slug);
if (missing.length) throw new Error(`No lead still for: ${missing.join(", ")}`);

// ---------- Text files ----------
const links = [
  ["Website", SITE],
  ["YouTube", "https://www.youtube.com/@atomantic"],
  ["X", "https://x.com/antic"],
  ["Substack", "https://antic.substack.com/"],
  ["Spotify", "https://open.spotify.com/artist/19RqPsiHt02T8POTbS9MDr"],
  ["Apple Music", "https://music.apple.com/us/artist/atomantic/6819566059"]
];
const text = (name, body) => writeFileSync(join(kit, name), body.trim() + "\n");
text("bio.txt", `ADAM EIVY: BIO\n\nOne sentence\n\n${shortBio}\n\n\nShort\n\n${mediumBio}\n\n\nFull\n\n${longBio}`);
text("artist-statement.txt", `ARTIST STATEMENT\n\nWe make art to dream bigger.\n\n${statement.join("\n\n")}\n\nAdam Eivy`);
text(
  "projects.txt",
  `PROJECTS\n\n${projects
    .map((v) => [v.title, [kind(v), v.part, released(v), v.runtime].filter(Boolean).join(", "), credits(v), blurb(v), `${SITE}/videos/${v.slug}/`, v.links?.youtube].filter(Boolean).join("\n"))
    .join("\n\n\n")}`
);
text(
  "read-me.txt",
  `ADAM EIVY PRESS KIT

${PDF}   Everything at a glance: bio, statement, projects, contact
bio.txt                   One sentence, short and full versions
artist-statement.txt      The artist statement
projects.txt              Every release with date, runtime, credits and links
stills/                   Full-size frames, named after the project
adam-eivy-headshot.jpg    Portrait of Adam

Credit stills as: Adam Eivy, "Project title"

Press and festival contact: ${EMAIL}

${links.map(([k, u]) => `${k}: ${u}`).join("\n")}`
);

// ---------- PDF ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
// Smaller copies keep the PDF light enough to email.
const pic = (name) => {
  const copy = join(work, name.replace("/", "-"));
  if (!existsSync(copy)) execFileSync("convert", [join(kit, name), "-resize", "1600x1600>", "-quality", "82", copy]);
  return pathToFileURL(copy).href;
};
const short = (u) => u.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
const lead = projects.find((v) => v.featured) || projects[0];
const rest = projects.filter((v) => v !== lead);
const PER_PAGE = 6;
const pages = [];
for (let i = 0; i < rest.length; i += PER_PAGE) pages.push(rest.slice(i, i + PER_PAGE));
const leadStills = stills.filter((s) => s.startsWith(lead.slug + "-"));

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Adam Eivy press kit</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Instrument+Serif:ital@1&display=block">
<style>
@page { size: 13.333in 7.5in; margin: 0 }
* { box-sizing: border-box; margin: 0 }
body { font: 17px/1.5 Archivo, sans-serif; color: #ecebf6; -webkit-print-color-adjust: exact }
.page { position: relative; width: 1280px; height: 720px; padding: 64px 72px; background: #0b0d1c; overflow: hidden; break-after: page }
.page:last-child { break-after: auto }
h1, h2, h3 { font-stretch: 62%; font-weight: 800; text-transform: uppercase; line-height: .95 }
h1 { font-size: 150px } h2 { font-size: 60px; margin-bottom: 32px } h3 { font-size: 27px }
em { font-family: "Instrument Serif", serif; font-style: italic; color: #ffc46b }
a { color: inherit; text-decoration: none }
.cover { padding: 0 } .cover img { display: block; width: 100%; height: 100%; object-fit: cover }
.cover::after { content: ""; position: absolute; inset: 0; background: linear-gradient(0deg, #0b0d1c 2%, rgba(11,13,28,.0) 62%) }
.cover div { position: absolute; left: 72px; bottom: 56px; z-index: 1 } .cover em { font-size: 44px; color: #ffc46b } .cover p { font-size: 19px; margin-top: 10px }
.two { display: grid; grid-template-columns: 460px 1fr; gap: 60px; align-items: center } .two img { width: 460px; height: 592px; object-fit: cover; object-position: 62% 50% }
.big { font-size: 22px; line-height: 1.5 } .big + .big { margin-top: 18px }
dl { display: grid; grid-template-columns: 120px 1fr; gap: 7px 20px; margin-top: 30px } dt { color: #a6a8c4 }
.quote { font-size: 74px; line-height: 1; margin-bottom: 40px; font-family: "Instrument Serif", serif; font-style: italic; color: #ffc46b }
.cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 44px; font-size: 18px }
.lead { display: grid; grid-template-columns: repeat(${Math.min(leadStills.length, 3)}, 1fr); gap: 20px; margin-bottom: 28px } .lead img { width: 100%; display: block }
.meta { color: #a6a8c4; font-size: 14px } .by { font-stretch: 100%; font-weight: 400; text-transform: none; margin-left: 12px; font-size: 15px }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px 28px } .grid img { width: 100%; height: 165px; object-fit: cover; display: block; margin-bottom: 10px }
.grid .page-text { font-size: 13px; line-height: 1.4; margin-top: 4px } .projects { padding: 32px 72px 0 } .grid h3 { font-size: 23px } .grid .meta { font-size: 12.5px; margin-top: 3px }
.contact img { position: absolute; right: 0; top: 0; width: 500px; height: 100%; object-fit: cover; object-position: 72% 50% } .contact p { font-size: 26px } .contact dl { font-size: 20px; margin-top: 36px; grid-template-columns: 160px 1fr; gap: 12px 20px }
</style></head><body>
<section class="page cover"><img src="${pic("stills/born-too-soon-1.jpg")}"><div><h1>Adam Eivy</h1><em>We make art to dream bigger.</em><p>Press kit, ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}</p></div></section>
<section class="page two"><img src="${pic("adam-eivy-headshot.jpg")}"><div><h2>Bio</h2>${longBio.split("\n\n").map((p) => `<p class="big">${esc(p)}</p>`).join("")}
<dl><dt>Based in</dt><dd>Seattle, Washington</dd><dt>Work</dt><dd>${projects.filter(isMusic).length} music videos, one series, first short films in production</dd><dt>Music</dt><dd>Released as atomantic</dd><dt>Contact</dt><dd><a href="mailto:${EMAIL}">${EMAIL}</a></dd></dl></div></section>
<section class="page"><h2>Artist statement</h2><p class="quote">We make art to dream bigger.</p><div class="cols">${statement.map((p) => `<p>${esc(p)}</p>`).join("")}</div></section>
<section class="page"><h2 style="margin-bottom:24px">${esc(lead.title)}</h2><div class="lead">${leadStills.slice(0, 3).map((s) => `<img src="${pic("stills/" + s)}">`).join("")}</div>
<p class="meta">${esc([kind(lead), lead.part, released(lead), lead.runtime].filter(Boolean).join("  ·  "))}</p><p class="meta">${esc(credits(lead))}</p><p style="margin-top:12px;max-width:760px">${esc(blurb(lead))}</p><p style="margin-top:12px"><a href="${SITE}/videos/${lead.slug}/">${short(SITE)}/videos/${lead.slug}</a></p></section>
${pages
  .map(
    (list) => `<section class="page projects"><h2 style="font-size:40px;margin-bottom:20px">Music videos <span class="meta by">Directed by Adam Eivy. Music by atomantic.</span></h2><div class="grid">${list
      .map((v) => `<a href="${SITE}/videos/${v.slug}/"><img src="${pic(`stills/${v.slug}-1.jpg`)}"><h3>${esc(v.title)}</h3><p class="meta">${esc([released(v), v.runtime].filter(Boolean).join("  ·  "))}</p><p class="page-text">${esc(blurb(v))}</p></a>`)
      .join("")}</div></section>`
  )
  .join("\n")}
<section class="page contact"><img src="${pic("stills/dream-tape-1.jpg")}"><h2>Contact</h2><p>For interviews, screenings and festival submissions:<br><a href="mailto:${EMAIL}"><em style="font-size:46px">${EMAIL}</em></a></p>
<dl>${links.map(([k, u]) => `<dt>${k}</dt><dd><a href="${u}">${esc(k === "Spotify" || k === "Apple Music" ? "atomantic" : short(u))}</a></dd>`).join("")}<dt>Credit stills</dt><dd>Adam Eivy, “Project title”</dd></dl></section>
</body></html>`;
writeFileSync(join(work, "kit.html"), html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(pathToFileURL(join(work, "kit.html")).href, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const over = await page.$$eval(".page", (all) => all.map((p, i) => (p.scrollHeight > p.clientHeight + 1 ? i + 1 : 0)).filter(Boolean));
if (over.length) throw new Error(`PDF page ${over.join(", ")} has more text than fits`);
if (!(await page.evaluate(() => document.fonts.check('20px "Archivo"')))) throw new Error("The Archivo font did not load");
await page.pdf({ path: join(kit, PDF), preferCSSPageSize: true, printBackground: true });
await browser.close();

// ---------- Publish into assets/press ----------
mkdirSync(PRESS, { recursive: true });
rmSync(ZIP, { force: true });
execFileSync("zip", ["-q", "-X", "-r", ZIP, "adam-eivy-press-kit"], { cwd: work });
cpSync(join(kit, PDF), join(PRESS, PDF));
for (const slug of ON_PAGE) {
  cpSync(join(kit, "stills", `${slug}-1.jpg`), join(PRESS, `${slug}-1.jpg`));
  execFileSync("convert", [join(kit, "stills", `${slug}-1.jpg`), "-resize", "960x", "-quality", "82", join(PRESS, `${slug}-thumb.jpg`)]);
}
rmSync(work, { recursive: true, force: true });
console.log(`Press kit: ${stills.length} stills, ${projects.length} projects, ${ON_PAGE.length} stills on the page`);
