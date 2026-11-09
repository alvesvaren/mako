import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { HttpError, type BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries, newestFirst, setFavorite, setPlayed } from '@/lib/jellyfin/library';
import { DEFAULT_VIEW } from '@/lib/library-view';
import { fetchQuery, SERVER, setupMockJellyfin } from '@test/jellyfin';

/**
 * The library as the app reads it from a server: Mako's queries against the mock Jellyfin, which
 * holds a made-up library and watch history (scripts/mock-jellyfin/catalog.ts).
 */
const server = setupMockJellyfin();

const names = (items: BaseItem[]) => items.map(({ Name }) => Name);
const view = (name: string) => server.find(name).Id;

describe('home rows', () => {
  it('continues what was last started, newest first', async () => {
    expect(names(await fetchQuery(libraryQueries.resume()))).toEqual(['Glaciärens hjärta', 'Orbital', 'Kapitel 4', 'Saltvind']);
  });

  it('brings logos for titles in progress, for the hero on home', async () => {
    const resume = await fetchQuery(libraryQueries.resume());
    expect(resume.find(({ Type }) => Type === 'Movie')?.ImageTags?.Logo).toMatch(/^l-/);
    expect(resume.find(({ Type }) => Type === 'Episode')?.ParentLogoImageTag).toMatch(/^l-/);
  });

  it('offers the next episode of series under way, leaving out ones already started', async () => {
    const next = await fetchQuery(libraryQueries.nextUp());
    expect(next.map(({ SeriesName, ParentIndexNumber, IndexNumber }) => `${SeriesName} S${ParentIndexNumber}E${IndexNumber}`)).toEqual(['De tysta vågorna S2E8']);
  });

  it('lists favorite movies and series A–Z', async () => {
    expect(names(await fetchQuery(libraryQueries.favorites()))).toEqual(['Lyktbärarna', 'Nattfjärilen: Ljusets fälla', 'Signal från Vega', 'Skuggornas stad']);
  });

  it('merges what was added to every library into one row, newest first', async () => {
    const views = await fetchQuery(libraryQueries.views());
    const latest = await Promise.all(views.map(({ Id }) => fetchQuery(libraryQueries.latest(Id))));
    // A series counts from its newest episode; on equal dates, libraries keep their order.
    expect(names(newestFirst(latest)).slice(0, 6)).toEqual(['Skuggornas stad', 'Glaciärens hjärta', 'Midsommar på landet', 'Köksrevolutionen', 'Midnattståget', 'Ljusår']);
  });

  it('suggests unwatched titles from a library, never the same one twice', async () => {
    const suggested = await fetchQuery(libraryQueries.suggestions(view('Filmer')));
    expect(suggested).toHaveLength(16);
    expect(new Set(names(suggested)).size).toBe(16);
    expect(suggested.filter(({ UserData }) => UserData?.Played)).toEqual([]);
  });

  it('tops the suggestions up with watched titles, after the unwatched ones', async () => {
    await setPlayed(server.find('Skidresan').Id, true);
    const suggested = await fetchQuery(libraryQueries.suggestions(view('Hemvideor')));
    expect(suggested.map(({ Name, UserData }) => `${Name}${UserData?.Played ? ' (watched)' : ''}`).slice(-1)).toEqual(['Skidresan (watched)']);
    expect(suggested).toHaveLength(3);
  });

  it('suggests a series split over two folders once', async () => {
    // Jellyfin merges the folders when it lists titles, but its watched filter lets the second folder's item through too.
    server.network.use(
      http.get(`${SERVER}/Items`, async ({ request }) => {
        const url = new URL(request.url);
        const response = await server.mock.handle(request);
        if (!url.searchParams.get('filters')?.includes('IsPlayed')) return response;
        url.searchParams.set('filters', 'IsUnplayed');
        const { Items: unwatched } = await (await server.mock.handle(new Request(url, request))).json();
        const body = await response.json();
        return HttpResponse.json({ ...body, Items: [...body.Items, { ...unwatched[0], Id: 'second-folder' }] });
      }),
    );
    const suggested = await fetchQuery(libraryQueries.suggestions(view('Serier')));
    expect(suggested).toHaveLength(5);
    expect(new Set(names(suggested)).size).toBe(5);
  });

  it('still fills the suggestions when everything is watched', async () => {
    for (const name of ['Midsommar på landet', 'Skidresan', 'Bröllopet']) await setPlayed(server.find(name).Id, true);
    expect(await fetchQuery(libraryQueries.suggestions(view('Hemvideor')))).toHaveLength(3);
  });
});

describe('watched state', () => {
  it('marks a movie watched and unwatched', async () => {
    const { Id } = server.find('Orbital');
    await setPlayed(Id, true);
    expect((await fetchQuery(libraryQueries.item(Id))).UserData).toMatchObject({ Played: true, PlaybackPositionTicks: 0 });
    await setPlayed(Id, false);
    expect((await fetchQuery(libraryQueries.item(Id))).UserData?.Played).toBe(false);
  });

  it('marks every episode of a series at once', async () => {
    const series = server.find('Köksrevolutionen');
    await setPlayed(series.Id, true);
    const [season] = await fetchQuery(libraryQueries.seasons(series.Id));
    const episodes = await fetchQuery(libraryQueries.episodes(series.Id, season.Id));
    expect(episodes.filter(({ UserData }) => !UserData?.Played)).toEqual([]);
    expect((await fetchQuery(libraryQueries.item(series.Id))).UserData).toMatchObject({ Played: true, UnplayedItemCount: 0 });
  });
});

describe('favorites', () => {
  it('adds a title to the favorites row and takes it away again', async () => {
    const { Id } = server.find('Orbital');
    await setFavorite(Id, true);
    expect(names(await fetchQuery(libraryQueries.favorites()))).toContain('Orbital');
    await setFavorite(Id, false);
    expect(names(await fetchQuery(libraryQueries.favorites()))).not.toContain('Orbital');
  });
});

describe('library grid', () => {
  const firstPage = async (sort: typeof DEFAULT_VIEW.sort, unplayed = false) => (await fetchQuery(libraryQueries.library(view('Filmer'), { sort, unplayed }))).slice(0, 3);

  it('lists A–Z by default', async () => {
    expect(names(await firstPage(DEFAULT_VIEW.sort))).toEqual(['Bron över fjärden', 'Den sista fyren', 'Det stora brödrånet']);
  });

  it('lists the newest additions first', async () => {
    expect(names(await firstPage('added'))).toEqual(['Glaciärens hjärta', 'Midnattståget', 'Den sista fyren']);
  });

  it('lists the newest releases first', async () => {
    expect((await firstPage('year')).map(({ ProductionYear }) => ProductionYear)).toEqual([2025, 2024, 2023]);
  });

  it('leaves out watched titles when only unwatched are shown', async () => {
    const unwatched = await fetchQuery(libraryQueries.library(view('Filmer'), { sort: 'name', unplayed: true }));
    expect(names(unwatched)).not.toContain('Höstljus');
    expect(unwatched.filter(({ UserData }) => UserData?.Played)).toEqual([]);
  });
});

describe('collections', () => {
  it('finds the collections a movie is part of', async () => {
    expect(names(await fetchQuery(libraryQueries.collections(server.find('Nattfjärilen: Ljusets fälla').Id)))).toEqual(['Nattfjärilen – samling']);
  });

  it('finds none for a movie outside any collection', async () => {
    expect(await fetchQuery(libraryQueries.collections(server.find('Orbital').Id))).toEqual([]);
  });

  it('lists a collection in release order', async () => {
    const collection = server.find('Nattfjärilen – samling');
    expect(names(await fetchQuery(libraryQueries.collection(collection.Id)))).toEqual(['Nattfjärilen', 'Nattfjärilen: Ljusets fälla', 'Nattfjärilen: Sista natten']);
  });

  it('fails with the server’s 404 on servers without the endpoint, which the page treats as none', async () => {
    server.network.use(http.get(`${SERVER}/Items/:id/Collections`, () => new HttpResponse(null, { status: 404 })));
    const error = await fetchQuery(libraryQueries.collections('any')).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404 });
  });
});

describe('newestFirst', () => {
  const added = (Id: string, date?: string, folderDate?: string): BaseItem => ({ Id, Type: 'Movie', DateCreated: date, DateLastMediaAdded: folderDate });

  it('merges libraries by when each item arrived', () => {
    const movies = [added('m2', '2026-11-04'), added('m1', '2026-10-01')];
    const shows = [added('s1', '2025-01-01', '2026-11-05'), added('s2', '2026-10-20')];
    expect(newestFirst([movies, shows]).map(({ Id }) => Id)).toEqual(['s1', 'm2', 's2', 'm1']);
  });

  it('keeps each library’s own order for items without dates, and skips libraries still loading', () => {
    expect(newestFirst([[added('a'), added('b')], undefined, [added('c')]]).map(({ Id }) => Id)).toEqual(['a', 'c', 'b']);
  });

  it('stops at the limit', () => {
    const many = (prefix: string) => Array.from({ length: 20 }, (_, index) => added(`${prefix}${index}`));
    expect(newestFirst([many('a'), many('b')], 24)).toHaveLength(24);
  });
});
