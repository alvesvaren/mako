// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { router } from 'expo-router';
import { describe, expect, it } from 'vitest';

import Home from '@/app/index';
import { TICKS_PER_SECOND } from '@/lib/jellyfin/api';
import { setPlayed } from '@/lib/jellyfin/library';
import { useMockJellyfin } from '@test/jellyfin';
import { cardIn, cardsIn, renderScreen, rowTitles } from '@test/render';

/** Home against the mock Jellyfin and its made-up library (scripts/mock-jellyfin/catalog.ts). */
const server = useMockJellyfin();

describe('home', () => {
  it('shows what is under way first, then one recently added row, then a row per library', async () => {
    renderScreen(<Home />);
    expect(await rowTitles('Hemvideor')).toEqual(['Continue watching', 'Favorites', 'Recently added', 'Filmer', 'Serier', 'Hemvideor']);
  });

  it('continues titles in progress and next episodes in one row, latest activity first', async () => {
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Continue watching' });
    expect(cardsIn('Continue watching')).toEqual(['Glaciärens hjärta', 'Orbital', 'De tysta vågorna', 'Skuggornas stad', 'Saltvind']);
  });

  it('merges every library’s newest additions into one row, newest first', async () => {
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Recently added' });
    expect(cardsIn('Recently added').slice(0, 5)).toEqual(['Skuggornas stad', 'Glaciärens hjärta', 'Midsommar på landet', 'Köksrevolutionen', 'Midnattståget']);
  });

  it('fills a library’s row with unwatched titles while there are enough', async () => {
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Filmer' });
    const watched = ['Nattfjärilen', 'Kustbevakarna', 'Kustbevakarna 2', 'Höstljus', 'Isbrytaren', 'Papperstranor'];
    expect(cardsIn('Filmer').filter((name) => watched.includes(name ?? ''))).toEqual([]);
  });

  it('keeps a library’s row when everything in it is watched', async () => {
    for (const name of ['Midsommar på landet', 'Skidresan', 'Bröllopet']) await setPlayed(server.find(name).Id, true);
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Hemvideor' });
    expect(cardsIn('Hemvideor').sort()).toEqual(['Bröllopet', 'Midsommar på landet', 'Skidresan']);
  });

  it('carries on from where the user stopped when a continue watching card is pressed', async () => {
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Continue watching' });
    fireEvent.click(cardIn('Continue watching', 'Orbital'));
    const { Id, RunTimeTicks = 0 } = server.find('Orbital');
    // The mock history stopped Orbital 40 % in.
    const start = String(Math.floor(Math.round(RunTimeTicks * 0.4) / TICKS_PER_SECOND));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/player/[id]', params: { id: Id, start } });
  });

  it('opens a title from a row', async () => {
    renderScreen(<Home />);
    await screen.findByRole('heading', { name: 'Recently added' });
    fireEvent.click(cardIn('Recently added', 'Glaciärens hjärta'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/item/[id]', params: { id: server.find('Glaciärens hjärta').Id } });
  });
});
