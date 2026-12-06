import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bootstrap } from '@/lib/session';
import { fetchStreamyfinSettings } from '@/lib/streamyfin';
import { seedStorage } from '@test/native';

const JELLYFIN = 'https://jf.example.com';

/** What `GET /streamyfin/config` answers with; undefined means the plugin is not installed. */
let served: unknown;

const network = setupServer(
  http.get(`${JELLYFIN}/streamyfin/config`, () => (served === undefined ? new HttpResponse(null, { status: 404 }) : HttpResponse.json(served))),
);

beforeAll(async () => {
  network.listen({ onUnhandledFrame: 'error' });
  seedStorage({
    'mako.accounts': {
      sessions: [{ server: JELLYFIN, serverName: 'Home', token: 'token-a', userId: 'aaaa1111', userName: 'Alice', deviceId: 'device-a' }],
      activeId: 'aaaa1111',
      remember: true,
    },
  });
  await bootstrap();
});

afterAll(() => network.close());

describe('Seerr address from the Streamyfin plugin', () => {
  it('reads the seerr block that plugin 0.70 and later serve', async () => {
    served = { settings: { seerr: { serverUrl: { locked: false, value: 'https://seerr.example.com' } } } };
    expect((await fetchStreamyfinSettings()).seerrUrl).toBe('https://seerr.example.com');
  });

  it('reads the field that older plugins serve', async () => {
    served = { settings: { jellyseerrServerUrl: { locked: false, value: 'https://old.example.com' } } };
    expect((await fetchStreamyfinSettings()).seerrUrl).toBe('https://old.example.com');
  });

  it('prefers the seerr block when both are present', async () => {
    served = {
      settings: {
        seerr: { serverUrl: { value: 'https://seerr.example.com' } },
        jellyseerrServerUrl: { value: 'https://old.example.com' },
      },
    };
    expect((await fetchStreamyfinSettings()).seerrUrl).toBe('https://seerr.example.com');
  });

  it('has no address when the plugin is missing or the block is malformed', async () => {
    served = undefined;
    expect((await fetchStreamyfinSettings()).seerrUrl).toBeNull();
    served = { settings: { seerr: 'https://seerr.example.com' } };
    expect((await fetchStreamyfinSettings()).seerrUrl).toBeNull();
  });
});
