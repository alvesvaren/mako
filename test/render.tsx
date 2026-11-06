import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';

/** Renders a screen as the app would, with its own query cache and no retries. */
export function renderScreen(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

/** The titles of the rows on screen, top to bottom, once `first` has loaded. */
export async function rowTitles(first: string) {
  await screen.findByRole('heading', { name: first });
  return screen.getAllByRole('heading').map(({ textContent }) => textContent);
}

/** The cards in the row titled `title`, left to right, by name. */
export function cardsIn(title: string) {
  const row = screen.getByRole('heading', { name: title }).parentElement;
  if (!row) throw new Error(`No row "${title}"`);
  return within(row)
    .getAllByRole('button')
    .map((card) => card.getAttribute('aria-label'));
}

/** The card for `name` in the row titled `title`. */
export function cardIn(title: string, name: string) {
  const row = screen.getByRole('heading', { name: title }).parentElement;
  if (!row) throw new Error(`No row "${title}"`);
  return within(row).getByRole('button', { name });
}
