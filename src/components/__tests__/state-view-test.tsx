import { fireEvent, render, screen } from '@testing-library/react-native';
import { useNetworkState } from 'expo-network';

import { stringsFor } from '@/i18n';
import { HttpError } from '@/lib/jellyfin/api';

import { ErrorState } from '../state-view';

jest.mock('expo-network', () => ({
  useNetworkState: jest.fn(),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true })),
}));

const network = jest.mocked(useNetworkState);
const setConnected = (isConnected: boolean | undefined) => network.mockReturnValue({ isConnected } as ReturnType<typeof useNetworkState>);
const en = stringsFor('en');

describe('ErrorState', () => {
  beforeEach(() => setConnected(true));

  it('offers a retry for a server error and calls it', async () => {
    const retry = jest.fn();
    await render(<ErrorState error={new HttpError(502, 'bad gateway')} onRetry={retry} server="https://jf.example.com:8096" />);
    expect(screen.getByText(en.states.unreachableTitle)).toBeTruthy();
    expect(screen.getByText(en.states.unreachableMessage('jf.example.com'))).toBeTruthy();
    await fireEvent.press(screen.getByText(en.common.retry));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('says offline instead of the server error while the network is down, and hides retry', async () => {
    setConnected(false);
    await render(<ErrorState error={new HttpError(502, 'bad gateway')} onRetry={jest.fn()} />);
    expect(screen.getByText(en.states.offlineTitle)).toBeTruthy();
    expect(screen.queryByText(en.states.unreachableTitle)).toBeNull();
    expect(screen.queryByText(en.common.retry)).toBeNull();
  });

  it('keeps the way back while offline', async () => {
    setConnected(false);
    const back = jest.fn();
    await render(<ErrorState error={new TypeError('Network request failed')} onRetry={jest.fn()} onBack={back} />);
    await fireEvent.press(screen.getByText(en.common.back));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('does not call an unknown network state offline', async () => {
    setConnected(undefined);
    await render(<ErrorState error={new HttpError(500, 'boom')} onRetry={jest.fn()} />);
    expect(screen.getByText(en.common.retry)).toBeTruthy();
  });

  it('shows the message of an unexpected error', async () => {
    await render(<ErrorState error={new Error('Something broke')} />);
    expect(screen.getByText(en.states.genericTitle)).toBeTruthy();
    expect(screen.getByText('Something broke')).toBeTruthy();
    expect(screen.queryByText(en.common.retry)).toBeNull();
  });
});
