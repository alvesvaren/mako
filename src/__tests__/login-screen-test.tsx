// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { router } from 'expo-router';
import { describe, expect, it } from 'vitest';

import Login from '@/app/login';
import { getSession } from '@/lib/session';
import { setupMockJellyfin } from '@test/jellyfin';
import { renderScreen } from '@test/render';

/** Signing another user in through Quick Connect, against the mock Jellyfin. Nobody approves until a test does. */
const server = setupMockJellyfin({ approveAfterMs: Number.POSITIVE_INFINITY });

/** Continues with the server already in use, which the address field starts with. */
async function startQuickConnect() {
  renderScreen(<Login />);
  fireEvent.click(screen.getByText('Continue'));
  return screen.findByText(/^\d{6}$/);
}

describe('Quick Connect sign-in', () => {
  it('shows the code with a QR code to scan beside it while waiting', async () => {
    await startQuickConnect();
    expect(screen.getByText('Waiting for approval…')).toBeTruthy();
    expect(screen.getByText('Scan to approve on your phone')).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('signs the user in once the code is approved elsewhere', async () => {
    await startQuickConnect();
    server.mock.approveQuickConnect();
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'), { timeout: 4000 });
    expect(getSession()).toMatchObject({ userName: 'Mako Tester', token: server.mock.token });
  });
});
