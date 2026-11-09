// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { router } from 'expo-router';
import { describe, expect, it } from 'vitest';

import ItemScreen from '@/app/item/[id]';
import { setupMockJellyfin } from '@test/jellyfin';
import { native } from '@test/native';
import { cardIn, cardsIn, renderScreen } from '@test/render';

/** A title's page against the mock Jellyfin and its made-up library (scripts/mock-jellyfin/catalog.ts). */
const server = setupMockJellyfin();

function open(name: string) {
  native().routeParams = { id: server.find(name).Id };
  return renderScreen(<ItemScreen />);
}

describe('collections on a movie’s page', () => {
  it('lists the collection’s movies in release order, with this one marked', async () => {
    open('Nattfjärilen');
    await screen.findByRole('heading', { name: 'Part of Nattfjärilen – samling' });
    expect(cardsIn('Part of Nattfjärilen – samling')).toEqual(['Nattfjärilen', 'Nattfjärilen: Ljusets fälla', 'Nattfjärilen: Sista natten']);
    expect(cardIn('Part of Nattfjärilen – samling', 'Nattfjärilen').getAttribute('aria-selected')).toBe('true');
  });

  it('starts the row at this movie', async () => {
    open('Nattfjärilen: Ljusets fälla');
    await screen.findByRole('heading', { name: 'Part of Nattfjärilen – samling' });
    // The list renders from where it starts scrolled; earlier movies come into view going left.
    expect(cardsIn('Part of Nattfjärilen – samling')[0]).toBe('Nattfjärilen: Ljusets fälla');
  });

  it('opens another movie of the collection, and stays put on this one', async () => {
    open('Nattfjärilen: Ljusets fälla');
    await screen.findByRole('heading', { name: 'Part of Nattfjärilen – samling' });
    fireEvent.click(cardIn('Part of Nattfjärilen – samling', 'Nattfjärilen: Ljusets fälla'));
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(cardIn('Part of Nattfjärilen – samling', 'Nattfjärilen: Sista natten'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/item/[id]', params: { id: server.find('Nattfjärilen: Sista natten').Id } });
  });

  it('has no collection row for a movie outside any collection', async () => {
    open('Orbital');
    // Once the server has said Orbital is in no collection, and React has rendered that answer.
    await waitFor(() => expect(server.answered().some((path) => path.startsWith(`/Items/${server.find('Orbital').Id}/Collections`))).toBe(true));
    await act(async () => {});
    await screen.findByText(/^Resume/);
    expect(screen.queryByRole('heading', { name: /^Part of/ })).toBeNull();
  });
});
