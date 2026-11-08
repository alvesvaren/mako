import { buildCatalog, SERVER_ID, TICKS_PER_SECOND, USER_ID, USER_NAME, type Catalog, type Entry, type UserState } from './catalog.ts';

/**
 * A fake Jellyfin server as one function from Request to Response: the endpoints Mako calls, over a
 * made-up library with a watch history. Runs behind a real HTTP server for the emulator
 * (`server.ts`) and behind MSW in tests, so both see the same server.
 */

export type MockOptions = {
  /** Quick Connect requests are approved this long after they start; `approveQuickConnect` approves at once. */
  approveAfterMs?: number;
  now?: () => number;
};

type QuickConnect = { code: string; secret: string; startedAt: number; approved: boolean };

const EMPTY_STATE: UserState = { played: false, positionTicks: 0, favorite: false, lastPlayed: 0 };
const ACCESS_TOKEN = 'mock-access-token';
const SEGMENT_INTRO = { start: 20, end: 50 };
const OUTRO_S = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status });
const empty = (status = 204) => new Response(null, { status });
const notFound = () => new Response('Not found', { status: 404 });

/** Picks random entries in place of the server's random sort. */
const shuffle = <T>(items: T[]) => {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
};

const list = (value: string | null) => value?.split(',').filter(Boolean) ?? [];

export function createMockJellyfin({ approveAfterMs = 4000, now = Date.now }: MockOptions = {}) {
  const catalog: Catalog = buildCatalog(now());
  const { entries, views, state } = catalog;
  const quickConnects = new Map<string, QuickConnect>();

  const all = () => [...entries.values()];
  const userState = (id: string) => state.get(id) ?? EMPTY_STATE;
  const update = (id: string, change: Partial<UserState>) => state.set(id, { ...userState(id), ...change });

  const byEpisodeOrder = (a: Entry, b: Entry) => (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) || (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0);
  const episodesOf = (seriesId: string) => all().filter((entry) => entry.Type === 'Episode' && entry.SeriesId === seriesId).sort(byEpisodeOrder);
  const childrenOf = (entry: Entry): Entry[] => {
    if (entry.Type === 'Series') return all().filter((child) => child.Type === 'Season' && child.SeriesId === entry.Id).sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
    if (entry.Type === 'Season') return all().filter((child) => child.Type === 'Episode' && child.SeasonId === entry.Id).sort(byEpisodeOrder);
    if (entry.Type === 'BoxSet') return (entry.members ?? []).flatMap((id) => entries.get(id) ?? []);
    if (entry.Type === 'CollectionFolder') return all().filter((child) => child.library === entry.Id && ['Movie', 'Series', 'Video'].includes(child.Type));
    return [];
  };
  const descendantsOf = (entry: Entry): Entry[] => {
    if (entry.Type === 'CollectionFolder') return all().filter((child) => child.library === entry.Id);
    if (entry.Type === 'Series') return all().filter((child) => child.SeriesId === entry.Id);
    return childrenOf(entry);
  };
  /** The episodes a series or season stands for, for its watched state. */
  const episodesWithin = (entry: Entry) => (entry.Type === 'Series' ? episodesOf(entry.Id) : entry.Type === 'Season' ? childrenOf(entry) : []);

  function userData(entry: Entry) {
    const episodes = episodesWithin(entry);
    if (episodes.length) {
      const played = episodes.filter(({ Id }) => userState(Id).played).length;
      return {
        Played: played === episodes.length,
        PlayedPercentage: (played / episodes.length) * 100,
        UnplayedItemCount: episodes.length - played,
        PlaybackPositionTicks: 0,
        IsFavorite: userState(entry.Id).favorite,
      };
    }
    const own = userState(entry.Id);
    return {
      LastPlayedDate: own.lastPlayed ? new Date(own.lastPlayed).toISOString() : undefined,
      Played: own.played,
      PlaybackPositionTicks: own.positionTicks,
      PlayedPercentage: own.positionTicks && entry.RunTimeTicks ? (own.positionTicks / entry.RunTimeTicks) * 100 : undefined,
      IsFavorite: own.favorite,
    };
  }

  const isPlayed = (entry: Entry) => userData(entry).Played;

  /** The item as Jellyfin's API returns it, with image tags pointing at the generated artwork. */
  function dto(entry: Entry, query?: URLSearchParams) {
    const series = entry.SeriesId ? entries.get(entry.SeriesId) : undefined;
    const episodes = episodesWithin(entry);
    const { members: _members, library: _library, ...fields } = entry;
    // As on a real server, enableImageTypes also decides whether a list carries logo tags.
    const logos = query?.get('enableImageTypes')?.split(',').includes('Logo') ?? true;
    const logo = logos && ['Movie', 'Series'].includes(entry.Type) ? { Logo: `l-${entry.Id.slice(-6)}` } : {};
    return {
      ...fields,
      ServerId: SERVER_ID,
      SortName: entry.Name.toLowerCase(),
      ImageTags: entry.Type === 'CollectionFolder' ? {} : { Primary: `p-${entry.Id.slice(-6)}`, ...logo, ...(entry.Type === 'Episode' ? {} : { Thumb: `t-${entry.Id.slice(-6)}` }) },
      BackdropImageTags: ['Movie', 'Series', 'BoxSet'].includes(entry.Type) ? [`b-${entry.Id.slice(-6)}`] : [],
      ...(series && {
        SeriesPrimaryImageTag: `p-${series.Id.slice(-6)}`,
        ParentBackdropItemId: series.Id,
        ParentBackdropImageTags: [`b-${series.Id.slice(-6)}`],
        ParentThumbItemId: series.Id,
        ParentThumbImageTag: `t-${series.Id.slice(-6)}`,
        ...(logos && { ParentLogoItemId: series.Id, ParentLogoImageTag: `l-${series.Id.slice(-6)}` }),
      }),
      ...(episodes.length && { DateLastMediaAdded: episodes.map(({ DateCreated }) => DateCreated).sort().at(-1), ChildCount: episodes.length }),
      ProviderIds: {},
      UserData: userData(entry),
    };
  }

  const page = (items: Entry[], query: URLSearchParams) => {
    const start = Number(query.get('startIndex') ?? 0);
    const limit = query.has('limit') ? Number(query.get('limit')) : items.length;
    return { Items: items.slice(start, start + limit).map((entry) => dto(entry, query)), TotalRecordCount: items.length, StartIndex: start };
  };

  const SORTERS: Record<string, (a: Entry, b: Entry) => number> = {
    SortName: (a, b) => a.Name.localeCompare(b.Name, 'sv'),
    Name: (a, b) => a.Name.localeCompare(b.Name, 'sv'),
    DateCreated: (a, b) => a.DateCreated.localeCompare(b.DateCreated),
    ProductionYear: (a, b) => (a.ProductionYear ?? 0) - (b.ProductionYear ?? 0),
    PremiereDate: (a, b) => (a.PremiereDate ?? '').localeCompare(b.PremiereDate ?? ''),
    IsPlayed: (a, b) => Number(isPlayed(a)) - Number(isPlayed(b)),
    DatePlayed: (a, b) => userState(a.Id).lastPlayed - userState(b.Id).lastPlayed,
  };

  function sort(items: Entry[], query: URLSearchParams) {
    const keys = list(query.get('sortBy'));
    const orders = list(query.get('sortOrder'));
    // Random starts from a shuffle; the other keys then sort it, and the sort is stable, so ties stay shuffled.
    return (keys.includes('Random') ? shuffle(items) : [...items]).sort((a, b) => {
      for (const [index, key] of keys.entries()) {
        const direction = (orders[index] ?? orders[0]) === 'Descending' ? -1 : 1;
        const result = (SORTERS[key]?.(a, b) ?? 0) * direction;
        if (result) return result;
      }
      return 0;
    });
  }

  /** GET /Items: by ids, under a parent, by search term, with the type, watched and favorite filters. */
  function items(query: URLSearchParams) {
    const ids = list(query.get('ids'));
    const parent = query.get('parentId') ? entries.get(query.get('parentId') ?? '') : undefined;
    const recursive = query.get('recursive') === 'true';
    let found = ids.length
      ? ids.flatMap((id) => entries.get(id) ?? [])
      : parent
        ? recursive
          ? descendantsOf(parent)
          : childrenOf(parent)
        : recursive
          ? all().filter((entry) => entry.library)
          : views;
    const types = list(query.get('includeItemTypes'));
    if (types.length) found = found.filter((entry) => types.includes(entry.Type));
    const term = query.get('searchTerm')?.toLowerCase();
    if (term) found = found.filter((entry) => entry.Name.toLowerCase().includes(term));
    for (const filter of list(query.get('filters'))) {
      if (filter === 'IsFavorite') found = found.filter((entry) => userState(entry.Id).favorite);
      if (filter === 'IsPlayed') found = found.filter(isPlayed);
      if (filter === 'IsUnplayed') found = found.filter((entry) => !isPlayed(entry));
      if (filter === 'IsResumable') found = found.filter((entry) => userState(entry.Id).positionTicks > 0);
    }
    return page(sort(found, query), query);
  }

  /** Newest first; several new episodes of one series come as the series, like Jellyfin's grouping. */
  function latest(query: URLSearchParams) {
    const parent = entries.get(query.get('parentId') ?? '');
    const limit = Number(query.get('limit') ?? 16);
    const playable = (parent ? descendantsOf(parent) : all()).filter((entry) => ['Movie', 'Episode', 'Video'].includes(entry.Type));
    const groups: { container?: Entry; items: Entry[] }[] = [];
    for (const entry of playable.sort((a, b) => b.DateCreated.localeCompare(a.DateCreated))) {
      const container = entry.SeriesId ? entries.get(entry.SeriesId) : undefined;
      const group = container && groups.find((existing) => existing.container === container);
      if (group) group.items.push(entry);
      else groups.push({ container, items: [entry] });
      if (groups.length >= limit) break;
    }
    return groups.map(({ container, items: grouped }) => dto(container && grouped.length > 1 ? container : grouped[0]));
  }

  const byLastPlayed = (a: Entry, b: Entry) => userState(b.Id).lastPlayed - userState(a.Id).lastPlayed;

  function resume(query: URLSearchParams) {
    const inProgress = all().filter((entry) => ['Movie', 'Episode', 'Video'].includes(entry.Type) && userState(entry.Id).positionTicks > 0 && !userState(entry.Id).played);
    return page(inProgress.sort(byLastPlayed), query);
  }

  /** For each series under way, the episode after the last one watched; for one series, its first unwatched. */
  function nextUp(query: URLSearchParams) {
    const seriesId = query.get('seriesId');
    const resumable = query.get('enableResumable') !== 'false';
    const series = seriesId ? [entries.get(seriesId)].filter((entry) => entry !== undefined) : all().filter((entry) => entry.Type === 'Series');
    const next = series.flatMap((show) => {
      const episodes = episodesOf(show.Id);
      const lastWatched = episodes.findLastIndex((episode) => userState(episode.Id).played);
      if (lastWatched < 0 && !seriesId) return [];
      const candidate = episodes.slice(lastWatched + 1).find((episode) => !userState(episode.Id).played) ?? (seriesId ? episodes[0] : undefined);
      if (!candidate || (!resumable && userState(candidate.Id).positionTicks > 0)) return [];
      return [{ candidate, at: Math.max(...episodes.map(({ Id }) => userState(Id).lastPlayed)) }];
    });
    return page(next.sort((a, b) => b.at - a.at).map(({ candidate }) => candidate), query);
  }

  function episodes(seriesId: string, query: URLSearchParams) {
    const series = episodesOf(seriesId);
    const adjacentTo = query.get('adjacentTo');
    if (adjacentTo) {
      const index = series.findIndex(({ Id }) => Id === adjacentTo);
      return page(index < 0 ? [] : series.slice(Math.max(0, index - 1), index + 2), new URLSearchParams());
    }
    const seasonId = query.get('seasonId');
    return page(seasonId ? series.filter((episode) => episode.SeasonId === seasonId) : series, query);
  }

  function setPlayed(id: string, played: boolean) {
    const entry = entries.get(id);
    if (!entry) return notFound();
    const targets = episodesWithin(entry);
    for (const target of targets.length ? targets : [entry]) update(target.Id, { played, positionTicks: 0, lastPlayed: now() });
    return json(userData(entry));
  }

  function setFavorite(id: string, favorite: boolean) {
    const entry = entries.get(id);
    if (!entry) return notFound();
    update(id, { favorite });
    return json(userData(entry));
  }

  /** One direct-playable source: H.264 with two audio tracks and an external SRT drawn by the app. */
  function playbackInfo(id: string) {
    const entry = entries.get(id);
    if (!entry) return notFound();
    return json({
      PlaySessionId: `play-${id.slice(-8)}-${now()}`,
      MediaSources: [
        {
          Id: id,
          Container: 'mp4',
          SupportsDirectPlay: true,
          SupportsDirectStream: true,
          Size: 1_400_000_000,
          Bitrate: 8_000_000,
          DefaultAudioStreamIndex: 1,
          MediaStreams: [
            { Type: 'Video', Index: 0, Codec: 'h264', Profile: 'High', Width: 1920, Height: 1080, AverageFrameRate: 24, BitRate: 7_500_000, BitDepth: 8, VideoRangeType: 'SDR' },
            { Type: 'Audio', Index: 1, Codec: 'aac', Language: 'swe', DisplayTitle: 'Svenska - AAC - Stereo', ChannelLayout: 'stereo', Channels: 2 },
            { Type: 'Audio', Index: 2, Codec: 'ac3', Language: 'eng', DisplayTitle: 'English - Dolby Digital - 5.1', ChannelLayout: '5.1', Channels: 6 },
            {
              Type: 'Subtitle',
              Index: 3,
              Codec: 'srt',
              Language: 'swe',
              DisplayTitle: 'Svenska',
              IsExternal: true,
              DeliveryMethod: 'External',
              DeliveryUrl: `Videos/${id}/${id}/Subtitles/3/0/Stream.srt`,
            },
          ],
        },
      ],
    });
  }

  /** A cue every ten seconds, so drawn subtitles are easy to check against the clock. */
  function subtitles() {
    const clock = (seconds: number) => {
      const two = (value: number) => String(value).padStart(2, '0');
      return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)},000`;
    };
    const cues = Array.from({ length: 360 }, (_, index) => `${index + 1}\n${clock(index * 10)} --> ${clock(index * 10 + 8)}\nUndertext vid ${clock(index * 10).slice(3, 8)}\n`);
    return new Response(cues.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  function segments(id: string) {
    const entry = entries.get(id);
    if (entry?.Type !== 'Episode') return json({ Items: [] });
    const end = (entry.RunTimeTicks ?? 0) / TICKS_PER_SECOND;
    const segment = (type: string, start: number, stop: number) => ({ Id: `${type}-${id}`, ItemId: id, Type: type, StartTicks: start * TICKS_PER_SECOND, EndTicks: stop * TICKS_PER_SECOND });
    return json({ Items: [segment('Intro', SEGMENT_INTRO.start, SEGMENT_INTRO.end), segment('Outro', end - OUTRO_S, end)] });
  }

  async function reportPlayback(request: Request, stopped: boolean) {
    const { ItemId, PositionTicks } = (await request.json()) as { ItemId?: string; PositionTicks?: number };
    const entry = ItemId ? entries.get(ItemId) : undefined;
    if (!entry || PositionTicks == null) return empty();
    // Like Jellyfin: past 90% counts as watched and clears the position.
    const done = stopped && entry.RunTimeTicks != null && PositionTicks > entry.RunTimeTicks * 0.9;
    update(entry.Id, done ? { played: true, positionTicks: 0, lastPlayed: now() } : { positionTicks: PositionTicks, lastPlayed: now() });
    return empty();
  }

  function startQuickConnect() {
    const code = String(Math.floor(100_000 + Math.random() * 900_000));
    const secret = `secret-${code}-${now()}`;
    quickConnects.set(secret, { code, secret, startedAt: now(), approved: false });
    return { code, secret };
  }

  const quickConnectState = (request: QuickConnect) => ({
    Code: request.code,
    Secret: request.secret,
    Authenticated: request.approved || now() - request.startedAt >= approveAfterMs,
  });

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Jellyfin's routes ignore case; so does this.
    const path = url.pathname.replace(/^\/+/, '').toLowerCase();
    const parts = path.split('/');
    const query = url.searchParams;
    const method = request.method;
    const route = (pattern: RegExp) => pattern.exec(path);

    if (path === 'system/info/public') return json({ ServerName: 'Mako Mock', Id: SERVER_ID, Version: '10.12.0', LocalAddress: url.origin });
    if (path === 'quickconnect/enabled') return json(true);
    if (path === 'quickconnect/initiate' && method === 'POST') {
      const { secret } = startQuickConnect();
      return json(quickConnectState(quickConnects.get(secret)!));
    }
    if (path === 'quickconnect/connect') {
      const pending = quickConnects.get(query.get('secret') ?? '');
      return pending ? json(quickConnectState(pending)) : notFound();
    }
    if (path === 'users/authenticatewithquickconnect' && method === 'POST') {
      const { Secret } = (await request.json()) as { Secret?: string };
      const pending = quickConnects.get(Secret ?? '');
      if (!pending || !quickConnectState(pending).Authenticated) return new Response('Unauthorized', { status: 401 });
      quickConnects.delete(pending.secret);
      return json({ AccessToken: ACCESS_TOKEN, ServerId: SERVER_ID, User: { Id: USER_ID, Name: USER_NAME } });
    }
    if (path === 'quickconnect/authorize') return json(true);

    if (path === 'userviews') return json({ Items: views.map((entry) => dto(entry)), TotalRecordCount: views.length });
    if (path === 'items') return json(items(query));
    if (path === 'items/latest') return json(latest(query));
    if (path === 'useritems/resume') return json(resume(query));
    if (path === 'shows/nextup') return json(nextUp(query));

    let match: RegExpExecArray | null;
    if ((match = route(/^shows\/([^/]+)\/seasons$/))) {
      const series = entries.get(match[1]);
      return series ? json(page(childrenOf(series), query)) : notFound();
    }
    if ((match = route(/^shows\/([^/]+)\/episodes$/))) return json(episodes(match[1], query));
    if ((match = route(/^items\/([^/]+)\/collections$/))) {
      const id = match[1];
      const sets = all().filter((entry) => entry.Type === 'BoxSet' && entry.members?.includes(id));
      return json(page(sets, query));
    }
    if ((match = route(/^items\/([^/]+)\/playbackinfo$/))) return playbackInfo(match[1]);
    if ((match = route(/^items\/([^/]+)\/images\/([^/]+)/))) return image(entries.get(match[1]), match[2], query);
    if ((match = route(/^items\/([^/]+)$/))) {
      const entry = entries.get(match[1]);
      return entry ? json(dto(entry)) : notFound();
    }
    if ((match = route(/^userplayeditems\/([^/]+)$/))) return setPlayed(match[1], method === 'POST');
    if ((match = route(/^userfavoriteitems\/([^/]+)$/))) return setFavorite(match[1], method === 'POST');
    if ((match = route(/^mediasegments\/([^/]+)$/))) return segments(match[1]);
    if (route(/^videos\/[^/]+\/[^/]+\/subtitles\/.+\.srt$/)) return subtitles();

    if (path === 'sessions/playing' || path === 'sessions/playing/progress') return method === 'POST' ? reportPlayback(request, false) : notFound();
    if (path === 'sessions/playing/stopped') return method === 'POST' ? reportPlayback(request, true) : notFound();
    if (path === 'sessions/capabilities/full') return empty();
    if (path === 'sessions') return json([]);
    if (path === 'playback/bitratetest') return new Response(new Uint8Array(Math.min(Number(query.get('size') ?? 0), 10_000_000)));
    // No avatars, no Streamyfin plugin: the app falls back as it would on a plain server.
    if (parts[0] === 'users' && parts[2] === 'images') return notFound();
    return notFound();
  }

  /** Approves every pending Quick Connect request, as a user would from another device. */
  const approveQuickConnect = () => quickConnects.forEach((request) => (request.approved = true));

  return { handle, catalog, approveQuickConnect, token: ACCESS_TOKEN, userId: USER_ID };
}

export type MockJellyfin = ReturnType<typeof createMockJellyfin>;

/** Artwork as SVG: a gradient in a colour of the item's own, with its name on it. */
function image(entry: Entry | undefined, type: string, query: URLSearchParams) {
  if (!entry) return notFound();
  const landscape = type.toLowerCase() !== 'primary' || entry.Type === 'Episode';
  const width = Number(query.get('fillWidth') ?? (landscape ? 640 : 300));
  const height = Number(query.get('fillHeight') ?? (landscape ? 360 : 450));
  const hue = [...entry.Id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);
  const escape = (text: string) => text.replace(/[<>&"]/g, (char) => `&#${char.charCodeAt(0)};`);
  const title = entry.Type === 'Episode' ? `${entry.SeriesName ?? ''} · S${entry.ParentIndexNumber}:E${entry.IndexNumber}` : entry.Name;
  const backdrop = type.toLowerCase() === 'backdrop';
  // Shrunk to fit long titles across the image.
  const size = Math.round(Math.min(Math.min(width, height) / 7, (width * 1.6) / Math.max(title.length, 1)));
  if (type.toLowerCase() === 'logo') {
    const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><text x="0" y="${Math.round(height * 0.8)}" fill="#fff" font-family="serif" font-weight="700" font-size="${size}">${escape(entry.Name)}</text></svg>`;
    return new Response(logo, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=86400' } });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,42%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},60%,16%)"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
${backdrop ? scenery(width, height, hue) : ''}
${backdrop ? '' : `<text x="50%" y="${landscape ? '55%' : '80%'}" fill="#fff" font-family="sans-serif" font-weight="700" font-size="${size}" text-anchor="middle">${escape(title)}</text>`}
</svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=86400' } });
}

/** A sun over two mountain ranges, so backdrops look like a scene behind the home screen's hero. */
function scenery(width: number, height: number, hue: number) {
  const ridge = (base: number, amplitude: number, phase: number) => {
    const points = Array.from({ length: 9 }, (_, index) => {
      const x = (index / 8) * width;
      const y = height * (base - amplitude * Math.abs(Math.sin(index * 1.3 + phase + hue)));
      return `${Math.round(x)},${Math.round(y)}`;
    });
    return `0,${height} ${points.join(' ')} ${width},${height}`;
  };
  return `<circle cx="${Math.round(width * 0.68)}" cy="${Math.round(height * 0.38)}" r="${Math.round(height * 0.16)}" fill="hsl(${(hue + 30) % 360},80%,75%)" opacity="0.85"/>
<polygon points="${ridge(0.72, 0.28, 0)}" fill="hsl(${(hue + 20) % 360},40%,24%)"/>
<polygon points="${ridge(0.9, 0.2, 2)}" fill="hsl(${(hue + 40) % 360},45%,12%)"/>`;
}
