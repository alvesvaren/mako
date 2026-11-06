// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stringsFor } from '@/i18n';
import { HttpError } from '@/lib/jellyfin/api';
import { native } from '@test/native';

import { ErrorState } from '../state-view';

const en = stringsFor('en');

describe('ErrorState', () => {
  beforeEach(() => {
    native().connected = true;
  });

  it('offers a retry for a server error and calls it', () => {
    const retry = vi.fn();
    render(<ErrorState error={new HttpError(502, 'bad gateway')} onRetry={retry} server="https://jf.example.com:8096" />);
    expect(screen.getByText(en.states.unreachableTitle)).toBeTruthy();
    expect(screen.getByText(en.states.unreachableMessage('jf.example.com'))).toBeTruthy();
    fireEvent.click(screen.getByText(en.common.retry));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('says offline instead of the server error while the network is down, and hides retry', () => {
    native().connected = false;
    render(<ErrorState error={new HttpError(502, 'bad gateway')} onRetry={vi.fn()} />);
    expect(screen.getByText(en.states.offlineTitle)).toBeTruthy();
    expect(screen.queryByText(en.states.unreachableTitle)).toBeNull();
    expect(screen.queryByText(en.common.retry)).toBeNull();
  });

  it('does not call an unknown network state offline', () => {
    native().connected = undefined;
    render(<ErrorState error={new HttpError(500, 'boom')} onRetry={vi.fn()} />);
    expect(screen.getByText(en.common.retry)).toBeTruthy();
  });

  it('shows the message of an unexpected error', () => {
    render(<ErrorState error={new Error('Something broke')} />);
    expect(screen.getByText(en.states.genericTitle)).toBeTruthy();
    expect(screen.getByText('Something broke')).toBeTruthy();
    expect(screen.queryByText(en.common.retry)).toBeNull();
  });
});
