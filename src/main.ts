import "@fontsource-variable/google-sans-flex/rond.css";
import "@fontsource-variable/noto-sans-jp";
import {
  api, formatRuntime, imageUrl, login, logout, quickConnectFinish, quickConnectStart, session, streamUrls, TICKS,
  type Item,
} from "./api";
import { h, icon, type IconName } from "./dom";
import { installMotion } from "./m3/motion";
import { loadingIndicator, materialShape } from "./m3/shapes";

installMotion();
const loader = () => h("div", { class: "page-loader" }, loadingIndicator(true));

const app = document.getElementById("app")!;
let views: Item[] = [];
let navToken = 0;

// ---- Router ----

type Route = { name: string; arg: string };

function parseRoute(): Route {
  const [name = "", arg = ""] = location.hash.replace(/^#\/?/, "").split("/");
  return { name: name || "home", arg: decodeURIComponent(arg) };
}

const go = (path: string) => (location.hash = `#/${path}`);

window.addEventListener("hashchange", render);

async function render() {
  const token = ++navToken;
  const route = parseRoute();
  if (!session) return renderLogin();
  if (!views.length) {
    app.replaceChildren(h("div", { class: "page-loader", style: "height:100%" }, loadingIndicator(true)));
    try {
      views = (await api.views()).Items;
    } catch (e) {
      return handleError(e);
    }
    if (token !== navToken) return;
  }
  if (route.name === "play") return renderPlayer(route.arg);

  const content = h("main", { class: "content" }, loader());
  app.replaceChildren(h("div", { class: "shell" }, rail(route), content));
  try {
    const page = await pageFor(route);
    if (token === navToken) content.replaceChildren(page);
  } catch (e) {
    if (token === navToken) handleError(e);
  }
}

function handleError(e: unknown) {
  if (e instanceof Error && e.message === "Unauthorized") {
    void logout().then(renderLogin);
  } else {
    toast(e instanceof Error ? e.message : String(e));
  }
}

function toast(message: string) {
  const el = h("div", { class: "snackbar body-medium", role: "status" }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
}

function pageFor(route: Route): Promise<HTMLElement> {
  switch (route.name) {
    case "library": return libraryPage(route.arg);
    case "item": return itemPage(route.arg);
    case "search": return searchPage();
    default: return homePage();
  }
}

// ---- Shell ----

function rail(route: Route) {
  const item = (label: string, ic: IconName, path: string, active: boolean) =>
    h("button", { class: `rail-item${active ? " active" : ""}`, onClick: () => go(path) },
      h("span", { class: "indicator" }, icon(ic)),
      h("span", { class: "label-medium" }, label));
  return h("nav", { class: "rail" },
    item("ホーム", "home", "", route.name === "home"),
    item("検索", "search", "search", route.name === "search"),
    views.map((v) => item(v.Name, "library", `library/${v.Id}`, route.name === "library" && route.arg === v.Id)),
    h("div", { class: "grow" }),
    h("button", { class: "rail-item", title: session!.userName, onClick: async () => { await logout(); views = []; renderLogin(); } },
      h("span", { class: "indicator" }, icon("logout")),
      h("span", { class: "label-medium" }, "ログアウト")));
}

// ---- Login ----

function renderLogin() {
  const error = h("p", { class: "error body-small" });
  const field = (label: string, type: string, name: string, value = "") =>
    h("label", { class: "field" },
      h("input", { type, name, value, required: true, autocomplete: "off", placeholder: " " }),
      h("span", null, label));
  const lastServer = localStorage.getItem("orina.server") ?? "";
  const codeBox = h("div", { class: "qc-code headline-large em" });
  const qcHint = h("p", { class: "body-medium on-variant" }, "Jellyfinの別のデバイスで、ユーザー設定の「Quick Connect」にこのコードを入力してください。");
  const qcPanel = h("div", { class: "qc", hidden: true }, qcHint, codeBox);
  let cancelQc = () => {};
  const quickBtn = h("button", { class: "btn m tonal", type: "button" }, "Quick Connectでサインイン");
  quickBtn.addEventListener("click", async () => {
    if (!qcPanel.hidden) { cancelQc(); return; }
    const server = String(new FormData(form as HTMLFormElement).get("server") ?? "").trim();
    error.textContent = "";
    if (!server) { error.textContent = "サーバーURLを入力してください"; return; }
    let stop = false;
    try {
      const qc = await quickConnectStart(server);
      codeBox.textContent = qc.code;
      qcPanel.hidden = false;
      quickBtn.textContent = "キャンセル";
      cancelQc = () => { stop = true; qcPanel.hidden = true; quickBtn.textContent = "Quick Connectでサインイン"; };
      if (await quickConnectFinish(qc, () => stop)) {
        localStorage.setItem("orina.server", server);
        views = [];
        go("");
        render();
      }
    } catch (err) {
      cancelQc();
      error.textContent = err instanceof Error && err.message === "QuickConnect disabled"
        ? "このサーバーではQuick Connectが無効です"
        : "Quick Connectに失敗しました。URLを確認してください";
    }
  });
  const form = h("form", { class: "login-card" },
    h("div", { class: "mark" }, materialShape()),
    h("div", null, h("h1", { class: "headline-medium em" }, "Orinaへようこそ"), h("p", { class: "body-large on-variant" }, "Jellyfinサーバーにサインインします")),
    field("サーバーURL", "text", "server", lastServer),
    field("ユーザー名", "text", "user"),
    field("パスワード", "password", "pw"),
    error,
    h("button", { class: "btn m", type: "submit" }, "サインイン"),
    qcPanel,
    quickBtn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form as HTMLFormElement);
    const btn = form.querySelector<HTMLButtonElement>("button")!;
    btn.disabled = true;
    error.textContent = "";
    try {
      const server = String(f.get("server"));
      await login(server, String(f.get("user")), String(f.get("pw")));
      localStorage.setItem("orina.server", server);
      views = [];
      go("");
      render();
    } catch (err) {
      error.textContent = err instanceof Error && err.message === "Unauthorized"
        ? "ユーザー名またはパスワードが違います"
        : "サーバーに接続できません。URLを確認してください";
      btn.disabled = false;
    }
  });
  app.replaceChildren(h("div", { class: "login" }, form));
}

// ---- Components ----

const art = (item: Item, wide: boolean) => {
  const type = wide ? (item.Type === "Episode" ? "Primary" : "Thumb") : "Primary";
  const src = imageUrl(item, type, wide ? 480 : 360) || (wide ? imageUrl(item, "Backdrop", 480) : "");
  const u = item.UserData;
  return h("div", { class: "art" },
    src ? h("img", { src, loading: "lazy", alt: "" }) : icon("film"),
    wide && u?.PlayedPercentage ? h("div", { class: "progress" }, h("i", { style: `width:${u.PlayedPercentage}%` })) : null,
    u?.Played ? h("span", { class: "badge ok" }, icon("check")) : null,
    !u?.Played && u?.UnplayedItemCount ? h("span", { class: "badge" }, String(u.UnplayedItemCount)) : null);
};

function subtitle(item: Item) {
  if (item.Type === "Episode") {
    return `${item.SeriesName ?? ""} · S${item.ParentIndexNumber ?? "?"}E${item.IndexNumber ?? "?"}`;
  }
  return item.ProductionYear ? String(item.ProductionYear) : "";
}

function card(item: Item, wide = false) {
  return h("button", { class: `card${wide ? " wide" : ""}`, onClick: () => go(`item/${item.Id}`) },
    art(item, wide),
    h("div", { class: "meta" },
      h("div", { class: "name label-large" }, item.Name),
      h("div", { class: "sub body-small" }, subtitle(item))));
}

function section(title: string, items: Item[], wide = false) {
  if (!items.length) return null;
  return h("section", null,
    h("div", { class: "row-head" }, h("h2", { class: "title-large em" }, title)),
    h("div", { class: "shelf" }, items.map((i) => card(i, wide))));
}

// ---- Pages ----

async function homePage() {
  const [resume, next] = await Promise.all([api.resume(), api.nextUp()]);
  const latest = await Promise.all(
    views.filter((v) => v.CollectionType === "movies" || v.CollectionType === "tvshows")
      .map(async (v) => [v, await api.latest(v.Id)] as const),
  );
  return h("div", { class: "page" },
    h("h1", { class: "display-small em" }, `こんにちは、${session!.userName}`),
    section("続きを見る", resume.Items, true),
    section("次に観る", next.Items, true),
    latest.map(([v, items]) => section(`${v.Name}の新着`, items)));
}

async function libraryPage(id: string) {
  const view = views.find((v) => v.Id === id);
  if (!view) return h("div", { class: "page" }, h("p", { class: "empty body-large" }, "ライブラリが見つかりません"));
  const grid = h("div", { class: "grid" });
  const more = h("div", { class: "page-loader", style: "min-height:96px" }, loadingIndicator(true));
  const count = h("span", { class: "body-medium on-variant" });
  let loaded = 0;
  let busy = false;
  let done = false;
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) void load();
  }, { rootMargin: "400px" });
  const load = async () => {
    if (busy) return;
    busy = true;
    try {
      const page = await api.library(view, loaded, 60);
      loaded += page.Items.length;
      grid.append(...page.Items.map((i) => card(i)));
      count.textContent = `${page.TotalRecordCount}件`;
      if (loaded >= page.TotalRecordCount || !page.Items.length) { done = true; observer.disconnect(); more.remove(); }
    } catch (e) {
      done = true;
      observer.disconnect();
      handleError(e);
    } finally {
      busy = false;
      // re-arm: the sentinel may still be in view after a short page
      if (!done) { observer.unobserve(more); observer.observe(more); }
    }
  };
  await load();
  return h("div", { class: "page" },
    h("div", { class: "row-head" }, h("h1", { class: "display-small em" }, view.Name), count), grid, more);
}

async function searchPage() {
  const results = h("div", { class: "grid" });
  const status = h("p", { class: "empty body-large" }, "タイトルを入力してください");
  const input = h("input", { placeholder: "映画、シリーズ、エピソードを検索", autofocus: true }) as HTMLInputElement;
  let timer: number;
  let seq = 0;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const mine = ++seq;
      const term = input.value.trim();
      if (!term) { results.replaceChildren(); status.textContent = "タイトルを入力してください"; return; }
      try {
        const res = await api.search(term);
        if (mine !== seq) return;
        results.replaceChildren(...res.Items.map((i) => card(i)));
        status.textContent = res.Items.length ? "" : "見つかりませんでした";
      } catch (e) { handleError(e); }
    }, 300);
  });
  queueMicrotask(() => input.focus());
  return h("div", { class: "page" },
    h("div", { class: "search" }, icon("search"), input), status, results);
}

async function itemPage(id: string) {
  const item = await api.item(id);
  const u = item.UserData ?? {};
  const isSeries = item.Type === "Series";
  const isSeason = item.Type === "Season";
  const playable = !isSeries && !isSeason && item.Type !== "BoxSet" && item.Type !== "Folder";

  const poster = imageUrl(item, "Primary", 480);
  const backdrop = imageUrl(item, "Backdrop", 1600);
  const meta = [
    item.ProductionYear, item.OfficialRating, formatRuntime(item.RunTimeTicks),
    item.CommunityRating ? `★ ${item.CommunityRating.toFixed(1)}` : "",
  ].filter(Boolean);

  const fav = h("button", {
    class: "btn s",
    "aria-pressed": !!u.IsFavorite,
    onClick: async () => {
      u.IsFavorite = !u.IsFavorite;
      fav.setAttribute("aria-pressed", String(!!u.IsFavorite));
      await api.setFavorite(item.Id, !!u.IsFavorite).catch(handleError);
    },
  }, icon("favorite"), "お気に入り");
  const played = h("button", {
    class: "btn s",
    "aria-pressed": !!u.Played,
    onClick: async () => {
      u.Played = !u.Played;
      played.setAttribute("aria-pressed", String(!!u.Played));
      await api.setPlayed(item.Id, !!u.Played).catch(handleError);
    },
  }, icon("check"), "視聴済み");

  const resumeSec = (u.PlaybackPositionTicks ?? 0) / TICKS;
  const heading = item.Type === "Episode" && item.SeriesId
    ? h("button", { class: "btn xs tonal", style: "align-self:flex-start", onClick: () => go(`item/${item.SeriesId}`) }, icon("back"), item.SeriesName ?? "")
    : null;

  const hero = h("section", { class: "hero" },
    backdrop ? h("img", { class: "bg", src: backdrop, alt: "" }) : null,
    h("div", { class: "hero-body" },
      poster ? h("div", { class: `poster${item.Type === "Episode" ? " wide" : ""}` }, h("img", { src: poster, alt: "" })) : null,
      h("div", { class: "hero-info" },
        heading,
        h("h1", { class: "display-small em" }, item.Name),
        h("div", { class: "chips" }, meta.map((m) => h("span", { class: "chip label-large" }, String(m))), (item.Genres ?? []).slice(0, 3).map((g) => h("span", { class: "chip label-large" }, g))),
        h("div", { class: "actions" },
          playable ? h("button", { class: "btn m", onClick: () => go(`play/${item.Id}`) }, icon("play"), resumeSec > 30 ? "続きから再生" : "再生") : null,
          playable ? played : null, fav))));

  return h("div", { class: "page" }, hero,
    item.Overview ? h("p", { class: "overview body-large" }, item.Overview) : null,
    isSeries ? await seasonsBlock(item) : null,
    isSeason ? await episodesBlock(item.SeriesId!, item.Id) : null);
}

async function seasonsBlock(series: Item) {
  const seasons = (await api.seasons(series.Id)).Items;
  const list = h("div", { class: "episodes" });
  const tabs = h("div", { class: "connected" });
  const select = async (s: Item) => {
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === s.Id)));
    list.replaceChildren(loader());
    list.replaceChildren(...(await episodesBlock(series.Id, s.Id, true)));
  };
  seasons.forEach((s) => tabs.append(h("button", { class: "btn s", "aria-pressed": false, "data-id": s.Id, onClick: () => select(s).catch(handleError) }, s.Name)));
  if (seasons[0]) {
    const next = seasons.find((s) => s.IndexNumber) ?? seasons[0];
    await select(next);
  }
  return h("section", { class: "episodes", style: "gap:16px" }, tabs, list);
}

async function episodesBlock(seriesId: string, seasonId: string): Promise<HTMLElement>;
async function episodesBlock(seriesId: string, seasonId: string, asList: true): Promise<HTMLElement[]>;
async function episodesBlock(seriesId: string, seasonId: string, asList = false) {
  const eps = (await api.episodes(seriesId, seasonId)).Items;
  const rows = eps.map((e) =>
    h("button", { class: "episode", onClick: () => go(`item/${e.Id}`) },
      h("div", { class: "thumb" }, imageUrl(e, "Primary", 320) ? h("img", { src: imageUrl(e, "Primary", 320), loading: "lazy", alt: "" }) : null,
        e.UserData?.PlayedPercentage ? h("div", { class: "progress" }, h("i", { style: `width:${e.UserData.PlayedPercentage}%` })) : null),
      h("div", { class: "text" },
        h("div", { class: "name title-medium" }, `${e.IndexNumber ?? ""}. ${e.Name}`),
        h("div", { class: "body-small on-variant" }, [formatRuntime(e.RunTimeTicks), e.UserData?.Played ? "視聴済み" : ""].filter(Boolean).join(" · ")),
        e.Overview ? h("div", { class: "desc body-medium" }, e.Overview) : null)));
  return asList ? rows : h("section", { class: "episodes" }, rows);
}

// ---- Player ----

const fmt = (s: number) => {
  s = Math.max(0, Math.floor(s));
  const m = Math.floor(s / 60);
  return `${Math.floor(m / 60) ? `${Math.floor(m / 60)}:` : ""}${String(m % 60).padStart(Math.floor(m / 60) ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
};

async function renderPlayer(id: string) {
  const token = navToken;
  const item = await api.item(id).catch((e) => { handleError(e); return null; });
  if (!item || token !== navToken) return;

  const playSessionId = crypto.randomUUID();
  const urls = streamUrls(item, playSessionId);
  const startSec = (item.UserData?.PlaybackPositionTicks ?? 0) / TICKS;
  let offset = 0; // seconds already cut off by a transcoded stream
  let transcoding = false;

  const video = h("video", { autoplay: true }) as HTMLVideoElement;
  const seek = h("input", { type: "range", min: 0, max: 1, step: 0.1, value: 0, "aria-label": "シーク" }) as HTMLInputElement;
  const slider = h("div", { class: "slider" }, seek);
  const time = h("span", { class: "time label-large" }, "0:00");
  const prevBtn = h("button", { class: "icon-btn", title: "前のエピソード", disabled: true, onClick: () => open(siblings.prev) }, icon("prev"));
  const nextBtn = h("button", { class: "icon-btn", title: "次のエピソード", disabled: true, onClick: () => open(siblings.next) }, icon("next"));
  const siblings: { prev?: Item; next?: Item } = {};
  if (item.Type === "Episode" && item.SeriesId) {
    void api.seriesEpisodes(item.SeriesId).then((r) => {
      const i = r.Items.findIndex((e) => e.Id === item.Id);
      if (i < 0 || token !== navToken) return;
      siblings.prev = r.Items[i - 1];
      siblings.next = r.Items[i + 1];
      (prevBtn as HTMLButtonElement).disabled = !siblings.prev;
      (nextBtn as HTMLButtonElement).disabled = !siblings.next;
    }).catch(() => {});
  }
  const playBtn = h("button", { class: "icon-btn m filled", title: "再生/一時停止", onClick: () => toggle() }, icon("pause"));
  const spinner = h("div", { class: "spin" }, loadingIndicator(true));
  const title = item.Type === "Episode" ? `${item.SeriesName} · ${item.Name}` : item.Name;
  const duration = () => (item.RunTimeTicks ? item.RunTimeTicks / TICKS : video.duration || 0);
  const position = () => offset + video.currentTime;

  const body = () => ({
    ItemId: item.Id, MediaSourceId: urls.sourceId, PlaySessionId: playSessionId,
    PositionTicks: Math.floor(position() * TICKS), IsPaused: video.paused,
    PlayMethod: transcoding ? "Transcode" : "DirectStream",
  });

  const source = (start: number) => {
    offset = transcoding ? start : 0;
    const base = transcoding ? urls.transcode + `&StartTimeTicks=${Math.floor(start * TICKS)}` : urls.direct;
    video.src = base;
    if (!transcoding && start) video.addEventListener("loadedmetadata", () => (video.currentTime = start), { once: true });
  };

  const toggle = () => (video.paused ? void video.play() : video.pause());
  const teardown = () => {
    clearInterval(reporter);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("mousemove", wake);
    clearTimeout(idleTimer);
    void api.report("/Stopped", body());
    video.removeAttribute("src");
    video.load();
  };
  const close = () => {
    teardown();
    if (document.fullscreenElement) void document.exitFullscreen();
    history.length > 1 ? history.back() : go(`item/${item.Id}`);
  };
  const open = (target: Item | undefined) => {
    if (!target) return;
    teardown();
    location.replace(`#/play/${target.Id}`);
  };

  const root = h("div", { class: "player" },
    video,
    h("div", { class: "top" }, h("button", { class: "icon-btn", onClick: close, title: "戻る" }, icon("back")), h("span", { class: "title-medium" }, title)),
    spinner,
    h("div", { class: "toolbar" }, playBtn, prevBtn, nextBtn, slider, time,
      h("button", { class: "icon-btn m", title: "全画面", onClick: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }, icon("fullscreen"))));

  let idleTimer = 0;
  const wake = () => {
    root.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => !video.paused && root.classList.add("idle"), 3000);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowRight") jump(10);
    else if (e.key === "ArrowLeft") jump(-10);
    else if (e.key === "N" && siblings.next) open(siblings.next);
    else if (e.key === "P" && siblings.prev) open(siblings.prev);
    else if (e.key === "f") void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
    else if (e.key === "Escape" && !document.fullscreenElement) close();
    wake();
  };
  const jump = (d: number) => seekTo(Math.min(Math.max(position() + d, 0), duration()));
  const seekTo = (sec: number) => {
    if (transcoding) { source(sec); void video.play(); }
    else video.currentTime = sec;
  };

  const sync = () => {
    const dur = duration();
    seek.max = String(dur || 1);
    if (!seek.matches(":active")) seek.value = String(position());
    slider.style.setProperty("--p", `${dur ? (position() / dur) * 100 : 0}%`);
    time.textContent = `${fmt(position())} / ${fmt(dur)}`;
  };
  seek.addEventListener("input", () => { slider.style.setProperty("--p", `${(+seek.value / (+seek.max || 1)) * 100}%`); });
  seek.addEventListener("change", () => seekTo(+seek.value));
  video.addEventListener("timeupdate", sync);
  video.addEventListener("click", toggle);
  video.addEventListener("dblclick", () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
  video.addEventListener("play", () => { playBtn.replaceChildren(icon("pause")); wake(); });
  video.addEventListener("pause", () => { playBtn.replaceChildren(icon("play")); root.classList.remove("idle"); });
  video.addEventListener("waiting", () => (spinner.style.display = ""));
  video.addEventListener("playing", () => (spinner.style.display = "none"));
  video.addEventListener("ended", () => (siblings.next ? open(siblings.next) : close()));
  video.addEventListener("error", () => {
    if (!transcoding) { transcoding = true; source(position() || startSec); void video.play(); }
    else toast("この動画は再生できません");
  });

  document.addEventListener("keydown", onKey);
  document.addEventListener("mousemove", wake);
  const reporter = window.setInterval(() => void api.report("/Progress", body()), 10_000);

  app.replaceChildren(root);
  source(startSec);
  void api.report("", body());
  wake();
}

render();
