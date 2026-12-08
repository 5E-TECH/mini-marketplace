import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, resetApiStateForTests } from '@/api/client';
import { AppProviders } from '@/app/AppProviders';
import { SessionProvider } from '@/auth/session';
import { installFakeApi } from '@/test/fake-api';
import { ConnectionBanner } from './ConnectionBanner';

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ConnectionBanner', () => {
  it('qayta chizilganda server o‘chiqligini darhol ko‘rsatadi (yangi hodisa kutmasdan)', async () => {
    installFakeApi({ me: 'down' });
    // Qobiq chizilishidan oldin so'rov xato bilan tugagan (masalan kirish sahifasida)
    await api.get('/admin/orders').catch(() => undefined);

    render(
      <AppProviders>
        <SessionProvider>
          <ConnectionBanner />
        </SessionProvider>
      </AppProviders>,
    );
    expect(screen.getByText('Server bilan aloqa yoʻq')).toBeInTheDocument();
  });
});
