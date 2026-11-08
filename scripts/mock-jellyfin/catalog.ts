/**
 * The mock server's library: made-up movies, series, home videos and collections, with a watch
 * history that puts something in every home row. Dates count back from when the catalog is built,
 * so "recently added" stays recent.
 */

export const SERVER_ID = 'mock0000000000000000000000000001';
export const USER_ID = 'user0000000000000000000000000001';
export const USER_NAME = 'Mako Tester';

export const TICKS_PER_SECOND = 10_000_000;
const MINUTE_TICKS = 60 * TICKS_PER_SECOND;
const DAY_MS = 86_400_000;

export type EntryType = 'CollectionFolder' | 'Movie' | 'Series' | 'Season' | 'Episode' | 'Video' | 'BoxSet';

export type Entry = {
  Id: string;
  Name: string;
  Type: EntryType;
  /** The library view the entry lives in; collections live in none. */
  library?: string;
  CollectionType?: string;
  Overview?: string;
  ProductionYear?: number;
  PremiereDate?: string;
  OfficialRating?: string;
  CommunityRating?: number;
  RunTimeTicks?: number;
  Genres?: string[];
  Status?: 'Continuing' | 'Ended';
  SeriesId?: string;
  SeriesName?: string;
  SeasonId?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  DateCreated: string;
  /** A box set's titles. */
  members?: string[];
};

export type UserState = { played: boolean; positionTicks: number; favorite: boolean; lastPlayed: number };

export type Catalog = {
  entries: Map<string, Entry>;
  views: Entry[];
  state: Map<string, UserState>;
};

/** A deterministic sequence, so every start of the server has the same library. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOVIES: [name: string, year: number, genres: string[]][] = [
  ['Glaciärens hjärta', 2019, ['Drama', 'Äventyr']],
  ['Midnattståget', 2021, ['Thriller']],
  ['Den sista fyren', 2016, ['Drama']],
  ['Orbital', 2023, ['Science Fiction']],
  ['Papperstranor', 2012, ['Drama', 'Familj']],
  ['Bron över fjärden', 2018, ['Kriminal', 'Thriller']],
  ['Saltvind', 2020, ['Romantik']],
  ['Järnskogen', 2015, ['Fantasy', 'Äventyr']],
  ['Kvarteret Kråkan', 2011, ['Komedi']],
  ['Signal från Vega', 2024, ['Science Fiction', 'Mysterium']],
  ['Ödemarkens röst', 2013, ['Western']],
  ['Lyktbärarna', 2022, ['Animerat', 'Familj']],
  ['Sju sekunder', 2017, ['Action']],
  ['Höstljus', 2010, ['Drama']],
  ['Spegelsjön', 2025, ['Skräck']],
  ['Kartritarens dotter', 2014, ['Historia', 'Drama']],
  ['Neonhjärtan', 2019, ['Musik', 'Romantik']],
  ['Det stora brödrånet', 2021, ['Komedi', 'Kriminal']],
  ['Isbrytaren', 2008, ['Äventyr']],
  ['Tusen öar', 2023, ['Dokumentär']],
  ['Förbjudna frekvenser', 2016, ['Thriller', 'Science Fiction']],
  ['Mormors trädgård', 2020, ['Familj']],
];

const COLLECTIONS: [name: string, films: [name: string, year: number][]][] = [
  [
    'Nattfjärilen – samling',
    [
      ['Nattfjärilen', 2014],
      ['Nattfjärilen: Ljusets fälla', 2017],
      ['Nattfjärilen: Sista natten', 2021],
    ],
  ],
  [
    'Kustbevakarna – samling',
    [
      ['Kustbevakarna', 2009],
      ['Kustbevakarna 2', 2012],
    ],
  ],
];

const SERIES: [name: string, year: number, seasons: number[], status: 'Continuing' | 'Ended', genres: string[]][] = [
  ['Skuggornas stad', 2018, [8, 8, 8], 'Continuing', ['Kriminal', 'Drama']],
  ['Polarstation Echo', 2016, [6, 6], 'Ended', ['Science Fiction']],
  ['Köksrevolutionen', 2024, [10], 'Continuing', ['Reality']],
  ['De tysta vågorna', 2012, [10, 10, 10, 10], 'Ended', ['Drama']],
  ['Ljusår', 2025, [6], 'Continuing', ['Science Fiction', 'Äventyr']],
];

const HOME_VIDEOS = ['Midsommar på landet', 'Skidresan', 'Bröllopet'];

const OVERVIEW =
  'En påhittad titel från Makos mockserver. Texten är här för att visa hur beskrivningar bryts över flera rader på detaljsidan, och hur långa den får bli innan de kortas av.';

export function buildCatalog(now = Date.now()): Catalog {
  const random = seeded(42);
  const entries = new Map<string, Entry>();
  const state = new Map<string, UserState>();
  let counter = 0;
  const id = (prefix: string) => `${prefix}${String(++counter).padStart(32 - prefix.length, '0')}`;
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();
  const add = (entry: Entry) => {
    entries.set(entry.Id, entry);
    return entry;
  };
  const rating = () => Math.round((5 + random() * 4) * 10) / 10;
  const ages = ['7', '11', '15', 'Btl'];

  const views = [
    add({ Id: id('view'), Name: 'Filmer', Type: 'CollectionFolder', CollectionType: 'movies', DateCreated: daysAgo(900) }),
    add({ Id: id('view'), Name: 'Serier', Type: 'CollectionFolder', CollectionType: 'tvshows', DateCreated: daysAgo(900) }),
    add({ Id: id('view'), Name: 'Hemvideor', Type: 'CollectionFolder', CollectionType: 'homevideos', DateCreated: daysAgo(900) }),
  ];
  const [movies, shows, home] = views;

  const movie = (name: string, year: number, genres: string[], added: number) =>
    add({
      Id: id('movie'),
      Name: name,
      Type: 'Movie',
      library: movies.Id,
      Overview: OVERVIEW,
      ProductionYear: year,
      PremiereDate: `${year}-0${1 + Math.floor(random() * 9)}-15T00:00:00.0000000Z`,
      OfficialRating: ages[Math.floor(random() * ages.length)],
      CommunityRating: rating(),
      RunTimeTicks: Math.round(85 + random() * 70) * MINUTE_TICKS,
      Genres: genres,
      DateCreated: daysAgo(added),
    });

  // Every few days something new, so recently added mixes the libraries.
  MOVIES.forEach(([name, year, genres], index) => movie(name, year, genres, 2 + index * 9 + Math.floor(random() * 5)));

  for (const [name, films] of COLLECTIONS) {
    const members = films.map(([film, year], index) => movie(film, year, ['Action', 'Äventyr'], 40 + index * 30).Id);
    add({ Id: id('boxset'), Name: name, Type: 'BoxSet', Overview: OVERVIEW, DateCreated: daysAgo(30), members });
  }

  SERIES.forEach(([name, year, seasons, status, genres], seriesIndex) => {
    const series = add({
      Id: id('series'),
      Name: name,
      Type: 'Series',
      library: shows.Id,
      Overview: OVERVIEW,
      ProductionYear: year,
      OfficialRating: '15',
      CommunityRating: rating(),
      Genres: genres,
      Status: status,
      DateCreated: daysAgo(300 - seriesIndex * 40),
    });
    seasons.forEach((count, seasonIndex) => {
      const seasonNumber = seasonIndex + 1;
      const season = add({
        Id: id('season'),
        Name: `Säsong ${seasonNumber}`,
        Type: 'Season',
        library: shows.Id,
        SeriesId: series.Id,
        SeriesName: name,
        IndexNumber: seasonNumber,
        ProductionYear: year + seasonIndex,
        DateCreated: series.DateCreated,
      });
      for (let episode = 1; episode <= count; episode++) {
        // The latest season of a running series arrives an episode at a time; older ones came at once.
        const latestSeason = seasonIndex === seasons.length - 1 && status === 'Continuing';
        const added = latestSeason ? 1 + seriesIndex * 3 + (count - episode) * 4 : 200 - seriesIndex * 30 - seasonIndex * 20;
        add({
          Id: id('episode'),
          Name: `Kapitel ${episode}`,
          Type: 'Episode',
          library: shows.Id,
          Overview: OVERVIEW,
          SeriesId: series.Id,
          SeriesName: name,
          SeasonId: season.Id,
          IndexNumber: episode,
          ParentIndexNumber: seasonNumber,
          ProductionYear: year + seasonIndex,
          PremiereDate: daysAgo(added + 7),
          OfficialRating: '15',
          CommunityRating: rating(),
          RunTimeTicks: Math.round(42 + random() * 18) * MINUTE_TICKS,
          DateCreated: daysAgo(added),
        });
      }
    });
  });

  HOME_VIDEOS.forEach((name, index) =>
    add({
      Id: id('video'),
      Name: name,
      Type: 'Video',
      library: home.Id,
      ProductionYear: 2020 + index,
      RunTimeTicks: (8 + index * 5) * MINUTE_TICKS,
      DateCreated: daysAgo(5 + index * 60),
    }),
  );

  seedHistory(entries, state, now);
  return { entries, views, state };
}

/** Watched and half-watched titles and a few favorites, so every home row has something in it. */
function seedHistory(entries: Map<string, Entry>, state: Map<string, UserState>, now: number) {
  const all = [...entries.values()];
  const byName = (name: string) => all.find((entry) => entry.Name === name);
  const episodesOf = (seriesName: string) =>
    all
      .filter((entry) => entry.Type === 'Episode' && entry.SeriesName === seriesName)
      .sort((a, b) => (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) || (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
  // The history falls in the last few days, so home ranks it as what the user is watching now.
  let clock = now - 3 * DAY_MS;
  const set = (entry: Entry | undefined, change: Partial<UserState>) => {
    if (!entry) return;
    clock += 3_600_000;
    const current = state.get(entry.Id) ?? { played: false, positionTicks: 0, favorite: false, lastPlayed: 0 };
    state.set(entry.Id, { ...current, lastPlayed: clock, ...change });
  };
  const halfway = (entry: Entry | undefined) => set(entry, { positionTicks: Math.round((entry?.RunTimeTicks ?? 0) * 0.4) });

  // Skuggornas stad: season 1 done, season 2 under way with an episode half watched.
  const shadows = episodesOf('Skuggornas stad');
  shadows.slice(0, 11).forEach((episode) => set(episode, { played: true }));
  halfway(shadows[11]);
  // Polarstation Echo: all watched.
  episodesOf('Polarstation Echo').forEach((episode) => set(episode, { played: true }));
  // De tysta vågorna: a couple of seasons in, so it is next up.
  episodesOf('De tysta vågorna').slice(0, 17).forEach((episode) => set(episode, { played: true }));

  for (const name of ['Nattfjärilen', 'Kustbevakarna', 'Kustbevakarna 2', 'Höstljus', 'Isbrytaren', 'Papperstranor']) set(byName(name), { played: true });
  // Saltvind: tried a month ago and left after a few minutes.
  const sampled = byName('Saltvind');
  set(sampled, { positionTicks: Math.round((sampled?.RunTimeTicks ?? 0) * 0.07), lastPlayed: now - 30 * DAY_MS });
  halfway(byName('Orbital'));
  halfway(byName('Glaciärens hjärta'));
  for (const name of ['Signal från Vega', 'Skuggornas stad', 'Lyktbärarna', 'Nattfjärilen: Ljusets fälla']) set(byName(name), { favorite: true });
}
