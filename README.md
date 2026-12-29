# atomantic.github.io

Adam Eivy's portfolio of shows, films and music videos, live at https://adameivy.com.

It is a static site: `index.html` (work), `statement.html` (artist statement, bio and press),
`assets/site.css`, `assets/site.js` and the catalog in `data/videos.json`. On deploy,
`tools/build.mjs` (plain Node, no dependencies) adds a page for every video at
`/videos/<slug>/` with its own share preview, and points the home page's share image at the
featured video. It also writes an RSS feed of the videos, newest first, at `/feed.xml`.
The home page opens on the player, then Shows & films, the Music videos grid, the Start here
picks and behind-the-scenes links.

## Add a video or film

Open `data/videos.json`, copy an entry to the top of `videos`, and fill it in:

```json
{
  "slug": "dream-tape",
  "type": "music-video",
  "title": "Dream Tape",
  "year": 2026,
  "description": "One or two sentences.",
  "youtube": "l4O27yxXgek",
  "featured": true,
  "links": {
    "youtube": "https://youtu.be/l4O27yxXgek",
    "x": "https://x.com/antic/status/...",
    "spotify": "https://open.spotify.com/track/...",
    "appleMusic": "https://music.apple.com/...",
    "suno": "https://suno.com/song/...",
    "other": [{ "label": "Behind the scenes", "url": "https://..." }]
  }
}
```

- Order in the file is the order on the page, so put the newest first.
- `type` is `music-video`, `short-film` or `series`. Shows and films get their own section above
  the music videos, with a "First short film" placeholder until one is added. Music videos are
  numbered by release (oldest is No. 01).
- For a show, `part` says what the video is ("Cold open and title sequence").
- Optional `chapters` add buttons that play from a named part:
  `[{ "label": "Cold open", "at": "0:00" }, { "label": "Title sequence", "at": "1:12" }]`.
- `youtube` is the video id and drives both the inline player and the thumbnail. For a
  self-hosted file use `video` (an .mp4 URL) plus `poster` instead.
- Optional `vertical` is the YouTube id of a vertical version (the part after `/shorts/`). It adds
  Wide / Vertical buttons under the player.
- `featured: true` puts that entry in the hero. Without it, the first entry is used.
- When the featured video changes, update the fallback `og:image` in `index.html` for
  previews of the source page. The deployment build sets the published image from the catalog.
- `slug` is required and becomes the video's address, so don't change it after release.
- Add `spotify` and `appleMusic` track links when the song is out. Without them those buttons
  open the artist page (music videos only).
- `date` ("2026-12-28") is the release date shown on the video's page and used to order the RSS feed.
- Optional: `runtime` ("3:42"), `credits` (music videos default to "Directed by Adam Eivy.
  Music by atomantic."), `poster`. Lyrics go in `data/lyrics/<slug>.txt`. Supported `links` keys: `youtube`, `x`,
  `spotify`, `appleMusic`, `suno`, `bandcamp`, `soundcloud`, `tiktok`, `instagram`, `vimeo`.
- `startHere` at the top of the file holds the picks in the Start here row.
- `channel` at the top of the file sets the Subscribe and Follow buttons on `index.html`
  and supplies fallback Spotify and Apple Music artist links for music videos without track links.
  Edit the Subscribe and Follow header links directly in the static `statement.html`.

## Add a making-of page

Write the page body in `data/making/<slug>.html` and put its pictures in `making/<slug>/`. The file
starts with a comment that holds the page's `title`, `description` and share `image` as JSON; the
build adds the header, footer and links, and publishes it at `/making/<slug>/`. The video's page
links to it by itself. For the home page, add it to the Behind the scenes list in `index.html`.
`be-unreasonably-ambitious.html` shows the parts to reuse (`bts-` classes in `assets/site.css`):
picture grids, before and after pairs, color swatches, rules and numbered steps.

## Update the press kit

The press section of `statement.html` links to a zip and a PDF in `assets/press/`. After adding a
video or changing the bio or statement, save its frames as `<folder>/stills/<slug>-1.jpg` (the lead
still) and `-2.jpg`, then run `node tools/press-kit.mjs <folder>` and commit `assets/press/`. It
rewrites the texts and PDF from the catalog and `statement.html` and keeps the pictures already in
the zip. Update the counts and zip size in the press section by hand. Needs Playwright, ImageMagick,
`zip` and `unzip`.

## Run locally

```
node tools/build.mjs
python3 -m http.server 8000 --directory _site
```

Then open http://localhost:8000 (opening the files directly won't work).

## Deploy

GitHub Pages serves the `public` branch. The `Deploy to GitHub Pages` workflow builds
`dev` and commits the result to `public` on every push to `dev`, so merging a pull request into `dev` publishes it. You can
also run the workflow by hand from the Actions tab.

## Classic portfolio

The previous Reveal.js portfolio is kept as a static page at `classic.html`, which still loads
its sections from `slides/`. The Grunt build that generated it has been removed.
