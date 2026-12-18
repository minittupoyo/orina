import { Device } from "./mygo";

export interface Item {
  Id: string;
  Name: string;
  Type: string;
  CollectionType?: string;
  SeriesName?: string;
  SeriesId?: string;
  SeasonName?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  ProductionYear?: number;
  Overview?: string;
  OfficialRating?: string;
  CommunityRating?: number;
  RunTimeTicks?: number;
  Genres?: string[];
  Taglines?: string[];
  ImageTags?: Record<string, string>;
  BackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  ParentBackdropImageTags?: string[];
  UserData?: {
    Played?: boolean;
    IsFavorite?: boolean;
    PlaybackPositionTicks?: number;
    PlayedPercentage?: number;
    UnplayedItemCount?: number;
  };
  MediaSources?: {
    Id: string;
    Container?: string;
    MediaStreams?: { Type: string; Codec?: string; Profile?: string }[];
  }[];
}

interface Page<T> {
  Items: T[];
  TotalRecordCount: number;
}

interface Session {
  server: string;
  token: string;
  userId: string;
  userName: string;
}

export const TICKS = 10_000_000;
const KEY = "orina.session";
const VERSION = "0.1.0";

let deviceName = "Desktop";
Device.name().then((n) => (deviceName = n));

function deviceId() {
  let id = localStorage.getItem("orina.deviceId");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("orina.deviceId", id);
  }
  return id;
}

export let session: Session | null = JSON.parse(localStorage.getItem(KEY) ?? "null");

function authHeader(token?: string) {
  const parts = [
    `Client="Orina"`,
    `Device="${deviceName}"`,
    `DeviceId="${deviceId()}"`,
    `Version="${VERSION}"`,
  ];
  if (token) parts.push(`Token="${token}"`);
  return `MediaBrowser ${parts.join(", ")}`;
}

export function normalizeServer(url: string) {
  url = url.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(url) ? url : `http://${url}`;
}

async function request<T>(
  server: string,
  token: string | undefined,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(server + path, {
    method,
    headers: {
      Authorization: authHeader(token),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(res.status === 401 ? "Unauthorized" : `HTTP ${res.status}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function call<T>(method: string, path: string, body?: unknown) {
  if (!session) throw new Error("Not signed in");
  return request<T>(session.server, session.token, method, path, body);
}

const qs = (params: Record<string, string | number | boolean | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

interface AuthResult { AccessToken: string; User: { Id: string; Name: string } }

function startSession(server: string, res: AuthResult) {
  session = { server, token: res.AccessToken, userId: res.User.Id, userName: res.User.Name };
  localStorage.setItem(KEY, JSON.stringify(session));
}

export async function login(serverInput: string, username: string, password: string) {
  const server = normalizeServer(serverInput);
  startSession(server, await request<AuthResult>(server, undefined, "POST", "/Users/AuthenticateByName", { Username: username, Pw: password }));
}

export interface QuickConnect { server: string; code: string; secret: string }

export async function quickConnectStart(serverInput: string): Promise<QuickConnect> {
  const server = normalizeServer(serverInput);
  const enabled = await request<boolean>(server, undefined, "GET", "/QuickConnect/Enabled");
  if (!enabled) throw new Error("QuickConnect disabled");
  const r = await request<{ Code: string; Secret: string }>(server, undefined, "POST", "/QuickConnect/Initiate");
  return { server, code: r.Code, secret: r.Secret };
}

/** Resolves once the code is approved and the session is stored; false if the request is rejected as expired. */
export async function quickConnectFinish(qc: QuickConnect, cancelled: () => boolean) {
  while (!cancelled()) {
    await new Promise((r) => setTimeout(r, 3000));
    if (cancelled()) return false;
    const st = await request<{ Authenticated: boolean }>(qc.server, undefined, "GET", `/QuickConnect/Connect?${qs({ secret: qc.secret })}`);
    if (st.Authenticated) {
      startSession(qc.server, await request<AuthResult>(qc.server, undefined, "POST", "/Users/AuthenticateWithQuickConnect", { Secret: qc.secret }));
      return true;
    }
  }
  return false;
}

export async function logout() {
  try {
    await call("POST", "/Sessions/Logout");
  } catch {}
  session = null;
  localStorage.removeItem(KEY);
}

const FIELDS = "Overview,Genres,Taglines,MediaSources";

export const api = {
  views: () => call<Page<Item>>("GET", `/UserViews?${qs({ userId: session!.userId })}`),
  resume: () =>
    call<Page<Item>>(
      "GET",
      `/Users/${session!.userId}/Items/Resume?${qs({ Limit: 12, MediaTypes: "Video" })}`,
    ),
  nextUp: () =>
    call<Page<Item>>("GET", `/Shows/NextUp?${qs({ userId: session!.userId, Limit: 12 })}`),
  latest: (parentId: string) =>
    call<Item[]>("GET", `/Users/${session!.userId}/Items/Latest?${qs({ ParentId: parentId, Limit: 16 })}`),
  library: (view: Item, start: number, limit: number) => {
    const types =
      view.CollectionType === "movies"
        ? "Movie"
        : view.CollectionType === "tvshows"
          ? "Series"
          : undefined;
    return call<Page<Item>>(
      "GET",
      `/Items?${qs({
        userId: session!.userId,
        ParentId: view.Id,
        Recursive: true,
        IncludeItemTypes: types,
        SortBy: "SortName",
        StartIndex: start,
        Limit: limit,
      })}`,
    );
  },
  item: (id: string) =>
    call<Item>("GET", `/Users/${session!.userId}/Items/${id}?${qs({ Fields: FIELDS })}`),
  seriesEpisodes: (seriesId: string) =>
    call<Page<Item>>("GET", `/Shows/${seriesId}/Episodes?${qs({ userId: session!.userId })}`),
  seasons: (seriesId: string) =>
    call<Page<Item>>("GET", `/Shows/${seriesId}/Seasons?${qs({ userId: session!.userId })}`),
  episodes: (seriesId: string, seasonId: string) =>
    call<Page<Item>>(
      "GET",
      `/Shows/${seriesId}/Episodes?${qs({ userId: session!.userId, seasonId, Fields: "Overview" })}`,
    ),
  search: (term: string) =>
    call<Page<Item>>(
      "GET",
      `/Items?${qs({
        userId: session!.userId,
        searchTerm: term,
        Recursive: true,
        IncludeItemTypes: "Movie,Series,Episode",
        Limit: 36,
      })}`,
    ),
  setPlayed: (id: string, played: boolean) =>
    call(played ? "POST" : "DELETE", `/Users/${session!.userId}/PlayedItems/${id}`),
  setFavorite: (id: string, fav: boolean) =>
    call(fav ? "POST" : "DELETE", `/Users/${session!.userId}/FavoriteItems/${id}`),
  report: (kind: "" | "/Progress" | "/Stopped", body: Record<string, unknown>) =>
    call("POST", `/Sessions/Playing${kind}`, body).catch(() => {}),
};

export function imageUrl(item: Item, type: "Primary" | "Backdrop" | "Thumb", width: number) {
  if (!session) return "";
  let id = item.Id;
  let tag: string | undefined;
  if (type === "Backdrop") {
    if (item.BackdropImageTags?.[0]) tag = item.BackdropImageTags[0];
    else if (item.ParentBackdropItemId) {
      id = item.ParentBackdropItemId;
      tag = item.ParentBackdropImageTags?.[0];
    }
  } else tag = item.ImageTags?.[type];
  if (!tag) return "";
  const path = type === "Backdrop" ? "Backdrop/0" : type;
  return `${session.server}/Items/${id}/Images/${path}?${qs({ maxWidth: width, tag, quality: 90 })}`;
}

const VIDEO_MIME: Record<string, string> = {
  h264: "avc1.640028",
  hevc: "hvc1.1.6.L153.B0",
  av1: "av01.0.08M.08",
  vp9: "vp09.00.10.08",
  vp8: "vp8",
};
const AUDIO_MIME: Record<string, string> = {
  aac: "mp4a.40.2",
  mp3: "mp3",
  ac3: "ac-3",
  eac3: "ec-3",
  opus: "opus",
  flac: "flac",
  vorbis: "vorbis",
};

// Whether the webview can play the source as-is
export function canDirectPlay(item: Item) {
  const src = item.MediaSources?.[0];
  if (!src) return true;
  const containers = (src.Container ?? "").split(",");
  const mime = containers.some((c) => ["mp4", "m4v", "mov"].includes(c))
    ? "video/mp4"
    : containers.includes("webm") ? "video/webm" : "";
  if (!mime) return false;
  const v = document.createElement("video");
  const ok = (type?: string, table?: Record<string, string>) => {
    if (!type) return true;
    const c = table?.[type.toLowerCase()];
    return !!c && v.canPlayType(`${mime}; codecs="${c}"`) !== "";
  };
  return (src.MediaStreams ?? []).every((m) =>
    m.Type === "Video" ? ok(m.Codec, VIDEO_MIME) : m.Type === "Audio" ? ok(m.Codec, AUDIO_MIME) : true,
  );
}

export function streamUrls(item: Item, playSessionId: string) {
  const s = session!;
  const sourceId = item.MediaSources?.[0]?.Id ?? item.Id;
  const base = `${s.server}/Videos/${item.Id}`;
  const common = { MediaSourceId: sourceId, ApiKey: s.token, PlaySessionId: playSessionId };
  return {
    sourceId,
    direct: `${base}/stream?${qs({ ...common, static: true })}`,
    transcode: `${base}/master.m3u8?${qs({
      ...common,
      VideoCodec: "h264",
      AudioCodec: "aac",
      SegmentContainer: "ts",
      MinSegments: 1,
      BreakOnNonKeyFrames: true,
      TranscodingMaxAudioChannels: 2,
      VideoBitRate: 12_000_000,
      AudioBitRate: 192_000,
    })}`,
  };
}

export function formatRuntime(ticks?: number) {
  if (!ticks) return "";
  const min = Math.round(ticks / TICKS / 60);
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
}
