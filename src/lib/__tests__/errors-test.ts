import { describe, expect, it } from 'vitest';
import { HttpError } from '@/lib/jellyfin/api';
import { classifyError, describeProblem } from '@/lib/errors';

describe('classifyError', () => {
  it('reports offline before anything else, whatever the error', () => {
    expect(classifyError(new HttpError(500, 'x'), false)).toBe('offline');
    expect(classifyError(undefined, false)).toBe('offline');
  });

  it('maps HTTP statuses to what the user can do about them', () => {
    expect(classifyError(new HttpError(401, 'x'), true)).toBe('signedOut');
    expect(classifyError(new HttpError(403, 'x'), true)).toBe('signedOut');
    expect(classifyError(new HttpError(404, 'x'), true)).toBe('notFound');
    expect(classifyError(new HttpError(502, 'x'), true)).toBe('unreachable');
    expect(classifyError(new HttpError(400, 'x'), true)).toBe('generic');
  });

  it('treats a failed fetch as an unreachable server', () => {
    expect(classifyError(new TypeError('Network request failed'), true)).toBe('unreachable');
  });

  it('falls back to generic', () => {
    expect(classifyError(new Error('boom'), true)).toBe('generic');
  });
});

describe('describeProblem', () => {
  it('names the host, without scheme, port or path', () => {
    expect(describeProblem('unreachable', { server: 'https://jf.example.com:8920/jellyfin' }).message).toContain('jf.example.com');
    expect(describeProblem('unreachable', { server: 'https://jf.example.com:8920/jellyfin' }).message).not.toContain('https');
  });

  it('shows the message of an unexpected error', () => {
    expect(describeProblem('generic', { error: new Error('boom') }).message).toBe('boom');
  });
});
