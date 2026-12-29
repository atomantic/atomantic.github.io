// Builds the published site into _site/: a copy of the repository plus one page per video
// (videos/<slug>/), its making-of page where one is written (making/<slug>/), a share image that follows the featured video, sitemap.xml
// and an RSS feed of the videos (feed.xml).
// No dependencies. Run: node tools/build.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");
const ORIGIN = "https://adameivy.com";
const SKIP = new Set([".git", ".github", "_site", "node_modules", "tools"]);
const DEFAULT_CREDITS = "Directed by Adam Eivy. Music by atomantic."; // music videos only

const KINDS = { "music-video": "Music video", "short-film": "Short film", series: "TV series" };
const isMusic = (v) => (v.type || "music-video") === "music-video";

const catalog = JSON.parse(readFileSync(join(ROOT, "data/videos.json"), "utf8")).videos;
// Shows and films first, as on the home page.
const videos = [...catalog.filter((v) => !isMusic(v)), ...catalog.filter(isMusic)];
const home = readFileSync(join(ROOT, "index.html"), "utf8");

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

for (const v of videos) {
  if (!/^[a-z0-9-]+$/.test(v.slug || "")) throw new Error(`"${v.title}" needs a slug of lowercase letters, digits and dashes`);
  if (v.type && !KINDS[v.type]) throw new Error(`"${v.title}" has an unknown type "${v.type}"`);
}
if (new Set(videos.map((v) => v.slug)).size !== videos.length) throw new Error("Two videos share a slug");

const thumb = (v, name = "maxresdefault") => (v.youtube ? `https://i.ytimg.com/vi/${v.youtube}/${name}.jpg` : v.poster || "");
const absolute = (url) => new URL(url, ORIGIN + "/").href;
const pageOf = (v) => `/videos/${v.slug}/`;
const makingFile = (v) => join(ROOT, "data/making", v.slug + ".html");
const hasMaking = (v) => existsSync(makingFile(v));
const makingOf = (v) => `/making/${v.slug}/`;

// Parts of the home page reused on every video page, with links made absolute.
function part(pattern, what) {
  const m = home.match(pattern);
  if (!m) throw new Error(`index.html has no ${what}`);
  return m[0].replace(/href="#(work|shows|music|start)"/g, 'href="/#$1"').replace(/href="\.\/"/g, 'href="/"');
}
const header = part(/<header class="masthead">[\s\S]*?<\/header>/, "masthead");
const followBand = part(/<aside class="follow-band"[\s\S]*?<\/aside>/, "follow band");
const sprite = part(/<svg width="0" height="0"[\s\S]*?<\/symbol>\s*<\/svg>/, "icon sprite");
const fonts = part(/<link\s+rel="stylesheet"\s+href="https:\/\/fonts[\s\S]*?\/>/, "font link");

function describe(v) {
  const text = (v.description || `${KINDS[v.type || "music-video"]} by Adam Eivy.`).replace(/\s+/g, " ").trim();
  return text.length <= 200 ? text : text.slice(0, 197).replace(/\s+\S*$/, "") + "…";
}

// data/lyrics/<slug>.txt: stanzas separated by blank lines, with optional [Section] labels.
function lyricsHtml(v) {
  const file = join(ROOT, "data/lyrics", v.slug + ".txt");
  if (!existsSync(file)) return "";
  return readFileSync(file, "utf8")
    .trim()
    .split(/\n{2,}/)
    .map((stanza) => {
      const m = /^\[(.+)\]\n?([\s\S]*)$/.exec(stanza);
      const label = m ? `<span class="label">${esc(m[1])}</span>` : "";
      return `<p>${label}${esc(m ? m[2] : stanza)}</p>`;
    })
    .join("\n");
}

function runtimeIso(runtime) {
  const m = /^(?:(\d+):)?(\d+):(\d\d)$/.exec(runtime || "");
  return m ? `PT${m[1] ? m[1] + "H" : ""}${+m[2]}M${+m[3]}S` : undefined;
}

const number = (v) => `No. ${String(v.no).padStart(2, "0")}`;

// Everything around <main>, shared by the video and making-of pages.
function shell({ title, ogTitle, ogType, description, url, image, ld, skipTo, main }) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${url}" />
    <meta name="theme-color" content="#0b0d1c" media="(prefers-color-scheme: dark)" />
    <meta name="theme-color" content="#e9ecf4" media="(prefers-color-scheme: light)" />
    <meta name="color-scheme" content="dark light" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="Adam Eivy" />
    <meta property="og:title" content="${esc(ogTitle)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:site" content="@antic" />
    <meta name="twitter:creator" content="@antic" />
    <link rel="alternate" type="application/rss+xml" title="Adam Eivy" href="/feed.xml" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    ${fonts}
    <link rel="stylesheet" href="/assets/site.css" />
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
  </head>
  <body>
    <a class="skip" href="#${skipTo[0]}">${skipTo[1]}</a>

    ${header}

${main}      ${followBand}
    </main>

    <footer class="footer">
      <div class="footer__inner">
        <p class="label">© ${new Date().getUTCFullYear()} Adam Eivy · <a href="/feed.xml">RSS</a></p>
        <a class="label" href="/">← All the work</a>
      </div>
    </footer>

    <div class="toast label" id="toast" role="status" aria-live="polite"></div>

    ${sprite}

    <script src="/assets/site.js" defer></script>
  </body>
</html>
`;
}

function videoPage(v, i) {
  const kind = KINDS[v.type || "music-video"];
  const url = ORIGIN + pageOf(v);
  const image = absolute(thumb(v));
  const title = `${v.title} | Adam Eivy`;
  const released = v.date
    ? new Date(v.date + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" })
    : v.year;
  const facts = [
    ["Released", released],
    ["Runtime", v.runtime],
    ["Credits", v.credits || (isMusic(v) ? DEFAULT_CREDITS : "")]
  ].filter(([, value]) => value);
  const others = [1, 2, 3, 4].map((n) => videos[(i + n) % videos.length]).filter((o, n, all) => o !== v && all.indexOf(o) === n);
  const lyrics = lyricsHtml(v);
  const watch = v.links?.youtube || v.links?.x || "/";
  const ld = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: v.title,
    description: describe(v),
    thumbnailUrl: image,
    uploadDate: v.date,
    duration: runtimeIso(v.runtime),
    embedUrl: v.youtube ? `https://www.youtube.com/embed/${v.youtube}` : undefined,
    contentUrl: v.video,
    isPartOf: v.type === "series" ? { "@type": "TVSeries", name: v.title } : undefined,
    creator: { "@type": "Person", name: "Adam Eivy", url: ORIGIN + "/" }
  };

  return shell({
    title,
    ogTitle: v.title,
    ogType: "video.other",
    description: describe(v),
    url,
    image,
    ld,
    skipTo: ["video-title", "Skip to the video"],
    main: `    <main>
      <article class="video" aria-labelledby="video-title">
        <div class="video__player" id="player" data-video="${v.slug}">
          <a class="media" href="${esc(watch)}"><img src="${esc(thumb(v))}" alt="Watch ${esc(v.title)}" /></a>
        </div>
        <header class="video__head">
          <p class="stage__eyebrow">${isMusic(v) ? `<span class="stage__no label">${number(v)}</span>` : ""}<span class="stage__kind label">${kind}</span></p>
          <h1 class="video__title" id="video-title">${esc(v.title)}</h1>
          ${v.part ? `<p class="stage__part">${esc(v.part)}</p>` : ""}
        </header>
        <div class="video__body">
          <div class="video__main">
            ${v.description ? `<p class="video__story">${esc(v.description)}</p>` : ""}
            <div id="video-chapters"></div>
            <div id="video-links"></div>
            ${hasMaking(v) ? `<p class="video__making"><a class="text-link" href="${makingOf(v)}">How it was made</a></p>` : ""}
          </div>
          <dl class="facts video__facts">
${facts.map(([k, value]) => `            <dt class="label">${k}</dt>\n            <dd>${esc(value)}</dd>`).join("\n")}
          </dl>
        </div>
${
  v.youtube
    ? `        <section aria-labelledby="stills-title">
          <div class="section-head"><h2 class="section-title" id="stills-title">Stills</h2></div>
          <ul class="stills">
${[1, 2, 3].map((n) => `            <li><img src="${thumb(v, "maxres" + n)}" width="1280" height="720" alt="Frame ${n} from ${esc(v.title)}" loading="lazy" onerror="this.parentNode.remove()" /></li>`).join("\n")}
          </ul>
        </section>`
    : ""
}
${
  lyrics
    ? `        <section aria-labelledby="lyrics-title">
          <div class="section-head"><h2 class="section-title" id="lyrics-title">Lyrics</h2></div>
          <div class="lyrics">${lyrics}</div>
        </section>`
    : ""
}
        <section aria-labelledby="more-title">
          <div class="section-head">
            <h2 class="section-title" id="more-title">Keep watching</h2>
            <a class="text-link" href="/#work">All projects</a>
          </div>
          <ul class="strip strip--more">
${others
  .map(
    (o) => `            <li><a class="thumb" href="${pageOf(o)}"><span class="thumb__img"><img src="${esc(thumb(o, "sddefault"))}" alt="" loading="lazy" /></span><span class="thumb__no label">${isMusic(o) ? number(o) : KINDS[o.type]}</span><span class="thumb__title">${esc(o.title)}</span></a></li>`
  )
  .join("\n")}
          </ul>
        </section>
      </article>

`
  });
}

// data/making/<slug>.html: a comment with { title, description, image } as JSON, then the page body.
// Its pictures sit in making/<slug>/ and are named without a folder.
function makingPage(v) {
  const m = /^<!--([\s\S]*?)-->\s*([\s\S]*)$/.exec(readFileSync(makingFile(v), "utf8"));
  if (!m) throw new Error(`data/making/${v.slug}.html must start with a comment holding its title, description and image`);
  const meta = JSON.parse(m[1]);
  for (const src of [meta.image, ...[...m[2].matchAll(/<img src="([^"]+)"/g)].map((img) => img[1])]) {
    if (!existsSync(join(ROOT, "making", v.slug, src))) throw new Error(`making/${v.slug}/${src} is missing`);
  }
  const url = ORIGIN + makingOf(v);
  const image = new URL(meta.image, url).href;
  const headline = `${v.title}: ${meta.title}`;
  return shell({
    title: `${headline} | Adam Eivy`,
    ogTitle: headline,
    ogType: "article",
    description: meta.description,
    url,
    image,
    ld: {
      "@context": "https://schema.org",
      "@type": "Article",
      headline,
      description: meta.description,
      image,
      about: { "@type": "VideoObject", name: v.title, url: ORIGIN + pageOf(v) },
      author: { "@type": "Person", name: "Adam Eivy", url: ORIGIN + "/" }
    },
    skipTo: ["making-title", "Skip to the page"],
    main: `    <main>
      <article class="bts" aria-labelledby="making-title">
        <div class="bts__top">
          <header class="bts__head">
            <p class="stage__eyebrow"><span class="stage__no label">Behind the scenes</span><span class="stage__kind label">${esc(meta.title)}</span></p>
            <h1 class="video__title" id="making-title">${esc(v.title)}</h1>
            <p><a class="text-link" href="${pageOf(v)}">Watch the video</a></p>
          </header>
          ${m[2].trim()}
        <p><a class="text-link" href="${pageOf(v)}">Watch the finished video</a></p>
      </article>

`
  });
}

// Release number: the oldest music video is No. 01, as on the home page.
videos.filter(isMusic).forEach((v, i, all) => {
  v.no = all.length - i;
});

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const name of readdirSync(ROOT)) {
  if (!SKIP.has(name)) cpSync(join(ROOT, name), join(OUT, name), { recursive: true });
}

const featured = videos.find((v) => v.featured) || videos[0];
const ogImage = /(<meta property="og:image" content=")[^"]*(")/;
if (!ogImage.test(home)) throw new Error("index.html has no og:image");
writeFileSync(join(OUT, "index.html"), home.replace(ogImage, (_, a, b) => a + esc(absolute(thumb(featured))) + b));

videos.forEach((v, i) => {
  const dir = join(OUT, "videos", v.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), videoPage(v, i));
});

const made = videos.filter(hasMaking);
for (const v of made) writeFileSync(join(OUT, "making", v.slug, "index.html"), makingPage(v));

const urls = ["/", "/statement.html", ...videos.map(pageOf), ...made.map(makingOf)];
writeFileSync(
  join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${ORIGIN}${u}</loc></url>`).join("\n")}\n</urlset>\n`
);

// RSS feed, newest first. A video without a date counts as newest, since new entries go on top.
const FEED_TEXT = "Shows, films and music videos by Adam Eivy. We make art to dream bigger.";
const feedItem = (v) => {
  const url = ORIGIN + pageOf(v);
  const image = absolute(thumb(v));
  const body = `<p><a href="${url}"><img src="${esc(image)}" alt="${esc(v.title)}" /></a></p>${v.description ? `<p>${esc(v.description)}</p>` : ""}${v.links?.youtube ? `<p><a href="${esc(v.links.youtube)}">Watch on YouTube</a></p>` : ""}`;
  return `    <item>
      <title>${esc(v.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
${v.date ? `      <pubDate>${new Date(v.date + "T12:00:00Z").toUTCString()}</pubDate>\n` : ""}      <category>${KINDS[v.type || "music-video"]}</category>
      <description>${esc(body)}</description>
      <media:content url="${esc(image)}" medium="image" />
    </item>`;
};
const newestFirst = [...catalog].sort((a, b) => (b.date || "9999").localeCompare(a.date || "9999"));
writeFileSync(
  join(OUT, "feed.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Adam Eivy</title>
    <link>${ORIGIN}/</link>
    <atom:link href="${ORIGIN}/feed.xml" rel="self" type="application/rss+xml" />
    <description>${FEED_TEXT}</description>
    <language>en-us</language>
${newestFirst.map(feedItem).join("\n")}
  </channel>
</rss>
`
);

console.log(`Built ${videos.length} video pages and ${made.length} making-of pages into _site/`);
