/* Adam Eivy portfolio: renders data/videos.json into the page and plays videos inline.
   Runs on the home page (#stage) and on each video's own page (#player). */
(function () {
  "use strict";

  var CATALOG_URL = "/data/videos.json";

  // Platform metadata for link pills, in display order.
  var PLATFORMS = [
    { key: "youtube", label: "YouTube", icon: "i-youtube", brand: "#ff0033" },
    { key: "x", label: "X post", icon: "i-x", brand: "var(--ink)" },
    { key: "spotify", label: "Spotify", icon: "i-spotify", brand: "#1ed760" },
    { key: "appleMusic", label: "Apple Music", icon: "i-apple", brand: "#fa2d48" },
    { key: "suno", label: "Suno", icon: "i-suno", brand: "#f5c542" },
    { key: "bandcamp", label: "Bandcamp", icon: "i-link", brand: "#1da0c3" },
    { key: "soundcloud", label: "SoundCloud", icon: "i-link", brand: "#ff5500" },
    { key: "tiktok", label: "TikTok", icon: "i-link", brand: "#25f4ee" },
    { key: "instagram", label: "Instagram", icon: "i-link", brand: "#e1306c" },
    { key: "vimeo", label: "Vimeo", icon: "i-link", brand: "#1ab7ea" }
  ];

  var playing = null; // { media, restore }
  var channel = {};
  var showcase = null;

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "style") node.setAttribute("style", v);
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function icon(id) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#" + id);
    svg.appendChild(use);
    return svg;
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function hashHue(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    return h;
  }

  function slugOf(v) {
    return (
      v.slug ||
      String(v.title || "video")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
    );
  }

  function pageOf(v) {
    return "/videos/" + slugOf(v) + "/";
  }

  // Real links that also work in place: new-tab clicks keep their normal behavior.
  function onPlainClick(a, fn) {
    a.addEventListener("click", function (e) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      fn();
    });
  }

  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.classList.remove("is-on");
    }, 2200);
  }

  // ---------- Media ----------

  function ytThumb(v, name) {
    return "https://i.ytimg.com/vi/" + v.youtube + "/" + name + ".jpg";
  }

  // `small` is for grid tiles: mqdefault is 320px wide and sddefault 640px (its bars are cropped by the tile).
  function posterNode(v, small) {
    if (v.poster) {
      return el("img", { src: v.poster, alt: "", loading: "lazy", decoding: "async" });
    }
    if (v.youtube) {
      var img = el("img", {
        src: ytThumb(v, small ? "mqdefault" : "maxresdefault"),
        srcset: small ? ytThumb(v, "mqdefault") + " 320w, " + ytThumb(v, "sddefault") + " 640w" : null,
        sizes: small ? "(max-width: 480px) 46vw, 200px" : null,
        alt: "",
        loading: small ? "lazy" : "eager",
        decoding: "async"
      });
      var fallback = function () {
        if (img.dataset.fallback) {
          img.style.visibility = "hidden";
          return;
        }
        img.dataset.fallback = "1";
        img.removeAttribute("srcset");
        img.src = ytThumb(v, "hqdefault");
      };
      img.addEventListener("load", function () {
        // YouTube serves a 120px grey placeholder when a size doesn't exist.
        if (img.naturalWidth > 0 && img.naturalWidth <= 120 && !img.dataset.fallback) fallback();
      });
      img.addEventListener("error", fallback);
      return img;
    }
    return el("div", { class: "poster-gen", style: "--h:" + hashHue(v.title || "") }, [
      el("span", { text: v.title || "" })
    ]);
  }

  // `at` is the second to start from (a chapter button), or 0.
  function playerNode(v, at) {
    if (v.youtube) {
      var params = "autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=" + encodeURIComponent(location.origin);
      if (at) params += "&start=" + at;
      // Not youtube-nocookie.com: on desktop Chrome its player stalls after a seek or once the
      // first ~30 seconds of buffer run out (Dec 2026). The same embed on youtube.com plays through.
      return el("iframe", {
        src: "https://www.youtube.com/embed/" + encodeURIComponent(v.youtube) + "?" + params,
        title: v.title + " (video)",
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
        allowfullscreen: true,
        referrerpolicy: "strict-origin-when-cross-origin"
      });
    }
    if (v.video) {
      return el("video", {
        src: v.video + (at ? "#t=" + at : ""),
        poster: v.poster || null,
        controls: true,
        autoplay: true,
        playsinline: true,
        preload: "metadata"
      });
    }
    return null;
  }

  // The YouTube player API is loaded on the first play, only to learn when a video ends.
  // If it can't load, the video still plays and the end card is simply skipped.
  var ytApi = null;
  function loadYtApi() {
    if (ytApi) return ytApi;
    ytApi = new Promise(function (resolve) {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      var before = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (before) before();
        resolve(window.YT);
      };
      document.head.appendChild(el("script", { src: "https://www.youtube.com/iframe_api", async: true }));
    });
    return ytApi;
  }

  function onEnded(player, done) {
    if (player.tagName === "VIDEO") {
      player.addEventListener("ended", done);
      return;
    }
    loadYtApi().then(function (YT) {
      if (!player.isConnected) return;
      new YT.Player(player, {
        events: {
          onStateChange: function (e) {
            if (e.data === 0 && player.isConnected) done(); // 0 = ended
          }
        }
      });
    });
  }

  function stopPlaying() {
    if (!playing) return;
    playing.restore();
    playing = null;
  }

  function followButtons() {
    return el("div", { class: "follow" }, [
      el("a", { class: "btn btn--yt", href: channel.youtubeSubscribe || channel.youtube, target: "_blank", rel: "noopener" }, [
        icon("i-youtube"), el("span", { text: "Subscribe" })
      ]),
      el("a", { class: "btn btn--x", href: channel.xFollow || channel.x, target: "_blank", rel: "noopener" }, [
        icon("i-x"), el("span", { text: "Follow @antic" })
      ])
    ]);
  }

  // The same project with its vertical (9:16) cut as the source. YouTube keeps a full-height
  // cover for Shorts under the name oardefault.
  function verticalCut(v) {
    return Object.assign({}, v, {
      youtube: v.vertical,
      video: null,
      poster: "https://i.ytimg.com/vi/" + v.vertical + "/oardefault.jpg",
      runtime: null
    });
  }

  // The player, plus Wide / Vertical buttons when the project has a vertical version.
  function buildPlayer(v, next) {
    var media = buildMedia(v, next);
    var box = el("div", { class: "player" }, [media]);
    var wide = null;
    var vertical = null;

    function show(isVertical) {
      if (media.classList.contains("media--vertical") === isVertical) return;
      var wasPlaying = media.classList.contains("is-playing");
      if (wasPlaying) playing = null;
      var swap = buildMedia(isVertical ? verticalCut(v) : v, next);
      swap.classList.toggle("media--vertical", isVertical);
      box.replaceChild(swap, media);
      media = swap;
      wide.setAttribute("aria-pressed", String(!isVertical));
      vertical.setAttribute("aria-pressed", String(isVertical));
      if (wasPlaying) media._play();
    }

    if (v.vertical) {
      wide = el("button", { type: "button", class: "shape shape--wide", "aria-pressed": "true", text: "Wide" });
      vertical = el("button", { type: "button", class: "shape shape--vertical", "aria-pressed": "false", text: "Vertical" });
      wide.addEventListener("click", function () {
        show(false);
      });
      vertical.addEventListener("click", function () {
        show(true);
      });
      box.appendChild(el("div", { class: "shapes", role: "group", "aria-label": "Version of " + v.title }, [wide, vertical]));
    }
    box._play = function (at) {
      if (at != null && v.vertical) show(false); // chapter times belong to the wide version
      media._play(at);
    };
    return box;
  }

  // `next` is { video, go }: the project offered when this one ends, and an optional
  // function that plays it in place. Without `go` the card links to its page.
  function buildMedia(v, next) {
    var media = el("div", { class: "media" });
    var canPlay = !!(v.youtube || v.video);

    function renderPoster() {
      // Remember whether focus was inside the media (e.g. on the playing iframe)
      // so we can restore it to the rebuilt play button instead of dropping to body.
      var hadFocus = media.contains(document.activeElement);
      media.textContent = "";
      media.classList.remove("is-playing");
      if (canPlay) {
        var btn = el("button", { type: "button", class: "media__play", "aria-label": "Play " + v.title }, [
          el("span", { class: "play-badge" }, [icon("i-play"), el("span", { text: "Play" }), v.runtime ? el("span", { class: "play-badge__time", text: v.runtime }) : null])
        ]);
        btn.addEventListener("click", function () {
          play();
        });
        media.appendChild(btn);
      } else if (v.links && v.links.x) {
        media.appendChild(
          el("a", { class: "media__play", href: v.links.x, target: "_blank", rel: "noopener", "aria-label": "Watch " + v.title + " on X" }, [
            el("span", { class: "play-badge" }, [icon("i-x"), el("span", { text: "Watch on X" })])
          ])
        );
      } else {
        media.appendChild(
          el("div", { class: "media__soon label" }, [el("span", { text: "Coming soon" })])
        );
      }
      media.appendChild(posterNode(v));
      if (hadFocus) {
        var playBtn = media.querySelector(".media__play");
        if (playBtn) playBtn.focus({ preventScroll: true });
      }
    }

    function showEndCard() {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      var hadFocus = media.contains(document.activeElement);
      playing = null;
      media.textContent = "";
      media.classList.remove("is-playing");
      media.classList.add("is-ended");
      var first = null;
      var up = null;
      if (next) {
        first = el("a", { class: "endcard__next", href: pageOf(next.video) }, [
          el("span", { class: "endcard__img" }, [posterNode(next.video, true), el("span", { class: "endcard__icon" }, [icon("i-play")])]),
          el("span", { class: "endcard__text" }, [
            el("span", { class: "label", text: "Up next" }),
            el("span", { class: "endcard__title", text: next.video.title })
          ])
        ]);
        if (next.go) onPlainClick(first, next.go);
        up = first;
      }
      var replay = el("button", { type: "button", class: "endcard__replay label", text: "Replay" });
      replay.addEventListener("click", function () {
        play();
      });
      media.appendChild(posterNode(v));
      media.appendChild(el("div", { class: "endcard" }, [
        up,
        el("div", { class: "endcard__follow" }, [
          el("p", { class: "endcard__ask", text: "Liked it? See the next one first." }),
          followButtons()
        ]),
        replay
      ]));
      if (hadFocus) (first || replay).focus({ preventScroll: true });
    }

    function play(at) {
      stopPlaying();
      media.classList.remove("is-ended");
      var player = playerNode(v, at || 0);
      if (!player) return;
      media.textContent = "";
      media.classList.add("is-playing");
      media.appendChild(player);
      playing = { media: media, restore: renderPoster };
      if (player.tagName === "IFRAME") player.focus({ preventScroll: true });
      onEnded(player, showEndCard);
    }

    renderPoster();
    media._play = play;
    return media;
  }

  // ---------- Links ----------

  function linksFor(v) {
    var links = Object.assign({}, v.links || {});
    if (!isMusic(v)) return links; // the artist pages only stand in for a missing track link
    if (!links.spotify && channel.spotify) links.spotify = channel.spotify;
    if (!links.appleMusic && channel.appleMusic) links.appleMusic = channel.appleMusic;
    return links;
  }

  function buildLinks(v) {
    var links = linksFor(v);
    var list = el("ul", { class: "links", "aria-label": "Watch, listen and share " + v.title });

    PLATFORMS.forEach(function (p) {
      var url = links[p.key];
      if (!url) return;
      list.appendChild(
        el("li", null, [
          el(
            "a",
            {
              href: url,
              target: "_blank",
              rel: "noopener",
              style: "--brand:" + p.brand,
              "data-platform": p.key
            },
            [icon(p.icon), el("span", { text: p.label })]
          )
        ])
      );
    });

    (links.other || []).forEach(function (o) {
      if (!o || !o.url) return;
      list.appendChild(
        el("li", null, [
          el("a", { href: o.url, target: "_blank", rel: "noopener" }, [icon("i-link"), el("span", { text: o.label || "Link" })])
        ])
      );
    });

    var share = el("button", { type: "button", class: "copy" }, [icon("i-share"), el("span", { text: "Share" })]);
    share.addEventListener("click", function () {
      var url = location.origin + pageOf(v);
      if (navigator.share) {
        navigator.share({ title: v.title + " by Adam Eivy", url: url }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(
          function () {
            toast("Link copied");
          },
          function () {
            toast(url);
          }
        );
      } else {
        toast(url);
      }
    });
    list.appendChild(el("li", null, [share]));
    return list;
  }

  function metaLine(v) {
    var bits = [];
    if (v.artist) bits.push(v.artist);
    if (v.year) bits.push(String(v.year));
    else if (v.date) bits.push(String(v.date).slice(0, 4));
    if (v.runtime) bits.push(v.runtime);
    return bits.join("  ·  ");
  }

  var KINDS = { "music-video": "Music video", "short-film": "Short film", series: "TV series" };

  function kindLabel(v) {
    return KINDS[v.type] || KINDS["music-video"];
  }

  function isMusic(v) {
    return (v.type || "music-video") === "music-video";
  }

  function seconds(time) {
    return String(time).split(":").reduce(function (sum, n) {
      return sum * 60 + Number(n);
    }, 0);
  }

  // Buttons that play the video from a named part, such as the title sequence.
  function buildChapters(v, playFrom) {
    if (!v.chapters || !v.chapters.length || !(v.youtube || v.video)) return null;
    return el("ol", { class: "chapters", "aria-label": "Parts of " + v.title }, v.chapters.map(function (c) {
      var btn = el("button", { type: "button", class: "chapter", "aria-label": "Play " + c.label + " from " + c.at }, [
        icon("i-play"),
        el("span", { class: "chapter__label", text: c.label }),
        el("span", { class: "chapter__at label", text: c.at })
      ]);
      btn.addEventListener("click", function () {
        playFrom(seconds(c.at));
      });
      return el("li", null, [btn]);
    }));
  }

  // Release number: the oldest music video is No. 01. Shows and films go by their kind instead.
  function numberAll(list) {
    list.forEach(function (v, i) {
      v._no = list.length - i;
    });
  }

  // ---------- Showcase: player, details, then shows and films apart from music videos ----------

  function buildShowcase(videos, startIndex) {
    var root = document.getElementById("stage");
    if (!root || !videos.length) return null;
    var total = videos.length;
    var current = -1;
    var thumbs = [];

    var mediaSlot = el("div", { class: "stage__media" });
    var no = el("span", { class: "stage__no label" });
    var kind = el("span", { class: "stage__kind label" });
    var title = el("h2", { class: "stage__title", id: "stage-title" });
    var prev = el("button", { type: "button", class: "nav-btn", "aria-label": "Previous project" }, [icon("i-prev")]);
    var next = el("button", { type: "button", class: "nav-btn", "aria-label": "Next project" }, [icon("i-next")]);
    var part = el("p", { class: "stage__part" });
    var chapterSlot = el("div", { class: "stage__chapters" });
    var meta = el("p", { class: "stage__meta label" });
    var desc = el("p", { class: "stage__desc" });
    var more = el("button", { type: "button", class: "more", "aria-expanded": "false", text: "Read more" });
    var page = el("a", { class: "text-link stage__page", text: "More about this" });
    var linksSlot = el("div", { class: "stage__links" });
    var reel = el("ol", { class: "reel", "aria-labelledby": "shows-title" });
    var strip = el("ol", { class: "strip", "aria-labelledby": "music-title" });

    var head = el("div", { class: "stage__head" }, [
      el("div", { class: "stage__eyebrow" }, [no, kind]),
      el("div", { class: "stage__titlerow" }, [title, el("div", { class: "stage__arrows" }, [prev, next])]),
      part
    ]);
    var status = el("div", { class: "sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true" });
    var detail = el("div", { class: "stage__detail" }, [meta, desc, el("p", { class: "stage__more" }, [more, page]), chapterSlot, linksSlot]);
    function group(id, name, list) {
      return el("section", { class: "group", id: id, "aria-labelledby": id + "-title" }, [
        el("h2", { class: "group__title", id: id + "-title", text: name }),
        list
      ]);
    }
    var rail = el("div", { class: "stage__rail" }, [group("shows", "Shows & films", reel), group("music", "Music videos", strip)]);

    root.appendChild(mediaSlot);
    root.appendChild(head);
    root.appendChild(rail);
    root.appendChild(detail);
    root.appendChild(status);

    videos.forEach(function (v, i) {
      var music = isMusic(v);
      var name = el("span", { class: "thumb__title", text: v.title });
      var tag = el("span", { class: "thumb__no label", text: (music ? "No. " + pad(v._no) : kindLabel(v)) + (v.year ? "  ·  " + v.year : "") });
      var btn = el("a", { class: "thumb", href: pageOf(v), "aria-label": "Play " + v.title }, [
        el("span", { class: "thumb__img" }, [posterNode(v, true)]),
        music ? tag : el("span", { class: "thumb__text" }, [tag, name, v.part ? el("span", { class: "thumb__part", text: v.part }) : null]),
        music ? name : null
      ]);
      onPlainClick(btn, function () {
        select(i, { play: true });
        showPlayer();
      });
      thumbs.push(btn);
      (music ? strip : reel).appendChild(el("li", null, [btn]));
    });

    if (!videos.some(function (v) { return v.type === "short-film"; })) {
      reel.appendChild(el("li", { class: "thumb thumb--soon" }, [
        el("span", { class: "thumb__img" }, [el("span", { text: "Short film" })]),
        el("span", { class: "thumb__text" }, [
          el("span", { class: "thumb__no label", text: "In production" }),
          el("span", { class: "thumb__title", text: "First short film" })
        ])
      ]));
    }

    more.addEventListener("click", function () {
      var open = desc.classList.toggle("is-open");
      more.setAttribute("aria-expanded", String(open));
      more.textContent = open ? "Read less" : "Read more";
    });
    function fitDescription() {
      if (desc.classList.contains("is-open")) return;
      more.hidden = desc.scrollHeight <= desc.clientHeight + 2;
    }
    window.addEventListener("resize", fitDescription);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitDescription);

    // Bring the player into view when it is above or below the visible part of the page.
    function showPlayer() {
      var box = mediaSlot.getBoundingClientRect();
      if (box.top >= 56 && box.bottom <= window.innerHeight) return;
      // The root scroll-behavior follows the reduced-motion preference in CSS.
      mediaSlot.scrollIntoView({ block: "start" });
    }

    function select(i, opts) {
      i = (i + total) % total;
      if (i === current) {
        if (opts && opts.play && !mediaSlot.querySelector(".is-playing")) mediaSlot.firstChild._play();
        return;
      }
      var initial = current === -1;
      current = i;
      var v = videos[i];
      if (playing && root.contains(playing.media)) playing = null;

      var following = (i + 1) % total;
      var media = buildPlayer(v, total > 1 ? {
        video: videos[following],
        go: function () {
          select(following, { play: true });
        }
      } : null);
      mediaSlot.textContent = "";
      mediaSlot.appendChild(media);
      mediaSlot.classList.remove("is-swap");
      void mediaSlot.offsetWidth;
      mediaSlot.classList.add("is-swap");

      no.hidden = !isMusic(v);
      no.textContent = no.hidden ? "" : "No. " + pad(v._no);
      part.textContent = v.part || "";
      part.hidden = !v.part;
      chapterSlot.textContent = "";
      var chapters = buildChapters(v, media._play);
      if (chapters) chapterSlot.appendChild(chapters);
      kind.textContent = kindLabel(v);
      title.textContent = v.title;
      var m = metaLine(v);
      meta.textContent = m;
      meta.hidden = !m;
      desc.textContent = v.description || "";
      desc.hidden = !v.description;
      desc.classList.remove("is-open");
      more.textContent = "Read more";
      more.setAttribute("aria-expanded", "false");
      fitDescription();
      page.href = pageOf(v);
      linksSlot.textContent = "";
      linksSlot.appendChild(buildLinks(v));

      thumbs.forEach(function (t, j) {
        t.classList.toggle("is-active", j === i);
        if (j === i) t.setAttribute("aria-current", "true");
        else t.removeAttribute("aria-current");
      });
      if (!(opts && opts.instant) && history.replaceState) history.replaceState(null, "", "#" + slugOf(v));
      if (opts && opts.play) media._play();
      if (!initial) {
        var year = v.year || (v.date && String(v.date).slice(0, 4));
        status.textContent = "Now showing " + (no.textContent || kind.textContent) + ": " + v.title + (year ? " (" + year + ")" : "");
      }
    }

    prev.addEventListener("click", function () {
      select(current - 1);
    });
    next.addEventListener("click", function () {
      select(current + 1);
    });

    root.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.target.tagName === "IFRAME") return;
      // Only switch videos with the arrow keys when focus is on the thumbnail rail
      // or the prev/next arrows. Arrows pressed on links/buttons in the detail area
      // (e.g. the Share button) must not rebuild the links and drop focus to body.
      var t = e.target;
      var inRail = reel.contains(t) || strip.contains(t);
      var onArrows = prev.contains(t) || next.contains(t);
      if (!inRail && !onArrows) return;
      var ni = current + (e.key === "ArrowLeft" ? -1 : 1);
      select(ni);
      if (inRail) {
        var idx = (ni + total) % total;
        if (thumbs[idx]) thumbs[idx].focus({ preventScroll: true });
      }
      e.preventDefault();
    });

    var x0 = null, y0 = null;
    function resetSwipe() {
      x0 = y0 = null;
    }
    mediaSlot.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return resetSwipe();
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    mediaSlot.addEventListener("touchcancel", resetSwipe);
    mediaSlot.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0;
      var dy = e.changedTouches[0].clientY - y0;
      resetSwipe();
      if (e.touches.length || Math.abs(dx) <= 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
      if (!mediaSlot.querySelector(".is-playing")) select(current + (dx < 0 ? 1 : -1));
    });

    select(startIndex || 0, { instant: true });
    return {
      select: select,
      indexOf: function (slug) {
        for (var k = 0; k < total; k++) if (slugOf(videos[k]) === slug) return k;
        return -1;
      }
    };
  }

  // ---------- Start here: hand-picked projects ----------

  function renderPicks(picks, videos) {
    var root = document.getElementById("picks");
    if (!root) return;
    (picks || []).forEach(function (p) {
      var v = videos.find(function (x) {
        return slugOf(x) === p.slug;
      });
      if (!v) return;
      root.appendChild(el("li", null, [
        el("a", { class: "pick", href: pageOf(v) }, [
          el("span", { class: "pick__img" }, [
            v.youtube ? el("img", { src: ytThumb(v, p.still || "maxres2"), alt: "", loading: "lazy", decoding: "async" }) : posterNode(v)
          ]),
          el("span", { class: "pick__title", text: v.title }),
          p.note ? el("span", { class: "pick__note", text: p.note }) : null
        ])
      ]));
    });
    if (!root.children.length) root.closest("section").hidden = true;
  }

  // ---------- A video's own page ----------

  function buildVideoPage(root, videos) {
    var i = videos.findIndex(function (v) {
      return slugOf(v) === root.dataset.video;
    });
    if (i < 0) return;
    root.textContent = "";
    root.appendChild(buildPlayer(videos[i], videos.length > 1 ? { video: videos[(i + 1) % videos.length] } : null));
    var chapters = buildChapters(videos[i], root.firstChild._play);
    if (chapters) document.getElementById("video-chapters").appendChild(chapters);
    var links = document.getElementById("video-links");
    if (links) {
      links.textContent = "";
      links.appendChild(buildLinks(videos[i]));
    }
  }

  function wireChannel(channel) {
    if (!channel) return;
    var yt = channel.youtubeSubscribe || channel.youtube;
    var x = channel.xFollow || channel.x;
    document.querySelectorAll("[data-cta-yt]").forEach(function (a) {
      if (yt) a.href = yt;
    });
    document.querySelectorAll("[data-cta-x]").forEach(function (a) {
      if (x) a.href = x;
    });
  }

  function init(data) {
    var videos = (data && data.videos) || [];
    var music = videos.filter(isMusic);
    var screen = videos.filter(function (v) {
      return !isMusic(v);
    });
    numberAll(music);
    channel = data.channel || {};
    wireChannel(channel);

    var list = screen.concat(music); // the order on the page
    var playerRoot = document.getElementById("player");
    if (playerRoot) buildVideoPage(playerRoot, list);
    var featuredIdx = list.findIndex(function (v) {
      return v.featured;
    });
    var hashIdx = list.findIndex(function (v) {
      return "#" + slugOf(v) === location.hash;
    });
    showcase = buildShowcase(list, hashIdx >= 0 ? hashIdx : Math.max(0, featuredIdx));
    renderPicks(data.startHere, list);
    // These sections are drawn after the browser has looked for the link's target.
    if (location.hash === "#shows" || location.hash === "#music") {
      var target = document.querySelector(location.hash);
      if (target) {
        target.scrollIntoView();
        // Text reflows when the web fonts arrive, which moves the target.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () {
          target.scrollIntoView({ behavior: "instant" });
        });
      }
    }

    window.addEventListener("hashchange", function () {
      if (!showcase) return;
      var i = showcase.indexOf(location.hash.slice(1));
      if (i >= 0) showcase.select(i);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") stopPlaying();
    });
  }

  var y = document.getElementById("year");
  if (y) y.textContent = String(new Date().getFullYear());

  fetch(CATALOG_URL, { cache: "no-cache" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(init)
    .catch(function (err) {
      var stage = document.getElementById("stage");
      if (stage) {
        stage.appendChild(
          el("p", { class: "load-error" }, [
            "The videos didn't load. You can watch them all on ",
            el("a", { href: "https://www.youtube.com/@atomantic", target: "_blank", rel: "noopener", text: "YouTube" }),
            "."
          ])
        );
      }
      if (window.console) console.error("Catalog failed to load:", err);
    });
})();
