import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const mocks = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', name: 'Alex', email: 'alex@example.test', plan: 'free', plan_expires_at: null },
    updateProfile: vi.fn(),
  }),
}));
vi.mock('../hooks/useFavoriteTeams', () => ({
  useFavoriteTeams: () => ({ favorites: [], isFavorite: () => false, toggleFavorite: vi.fn(), clearFavorites: vi.fn() }),
}));
vi.mock('../hooks/usePushNotifications', () => ({
  usePushNotifications: () => ({ supported: false, permission: 'unsupported', enabled: false, setEnabled: vi.fn() }),
}));
vi.mock('../components/ReferralsSection', () => ({ ReferralsSection: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser: mocks.updateUser } } }));

import { Settings } from './Settings';

function renderPage() {
  return render(<MemoryRouter><Settings /></MemoryRouter>);
}

function fillPasswordForm(password: string, confirmation: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirmation } });
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
}

beforeEach(() => { mocks.updateUser.mockReset().mockResolvedValue({ error: null }); });
afterEach(cleanup);

describe('Settings security controls', () => {
  it('updates a signed-in password via Supabase and confirms success', async () => {
    renderPage();
    fillPasswordForm('NewPassword123!', 'NewPassword123!');

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'NewPassword123!' }));
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Password updated successfully.');
    expect(screen.queryByLabelText('New password')).toBeNull();
  });

  it('blocks a mismatched confirmation and surfaces server errors', async () => {
    renderPage();
    fillPasswordForm('NewPassword123!', 'Different123!');
    expect(screen.getByRole('alert').textContent).toContain('passwords do not match');
    expect(mocks.updateUser).not.toHaveBeenCalled();

    mocks.updateUser.mockResolvedValueOnce({ error: new Error('Password change rejected') });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'NewPassword123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Password change rejected');
  });

  it('does not offer 2FA, email or SMS switches before those services exist', () => {
    renderPage();
    expect(screen.getByText('Not available yet for ScoreHub accounts.')).toBeTruthy();
    expect(screen.getByText(/Email and SMS match alerts are not available yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enable' })).toBeNull();
  });
});
