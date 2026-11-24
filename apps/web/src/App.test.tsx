import { render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { App } from './App';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('shows that the server works when /api/health returns 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })));

    render(<App />);

    expect(await screen.findByText('Serwer działa.')).toBeInTheDocument();
  });

  it('shows an error when /api/health returns 503', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })));

    render(<App />);

    expect(await screen.findByText('Brak połączenia z serwerem.')).toBeInTheDocument();
  });
});
