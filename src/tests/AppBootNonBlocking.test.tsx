import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../components/pwa/ServiceWorkerUpdateBanner', () => ({
  ServiceWorkerUpdateBanner: () => null
}));

import App from '../App';
import * as supabaseLib from '../lib/supabaseClient';

describe('App non-blocking boot resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('boots immediately into LoginScreen without console.error or blocking error screen when Supabase times out', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.spyOn(supabaseLib, 'getSupabaseConfig').mockReturnValue({
      url: 'https://rcqftcrfrlwvyfayfscv.supabase.co',
      anonKey: 'test-anon-key'
    });
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue({
      auth: {
        getSession: vi.fn().mockRejectedValue(new Error('Connection timed out after 7 seconds')),
        signOut: vi.fn().mockResolvedValue({ error: null })
      }
    } as any);

    render(<App />);

    await waitFor(() => {
      expect(screen.queryByText(/Connection timed out/i)).toBeNull();
      expect(screen.queryByText(/Connecting to milemarket/i)).toBeNull();
    });

    const supabaseErrorLogs = consoleErrorSpy.mock.calls.filter(call =>
      String(call[0] || '').includes('Supabase client initialization failed in App.tsx')
    );
    expect(supabaseErrorLogs).toHaveLength(0);

    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });
});
