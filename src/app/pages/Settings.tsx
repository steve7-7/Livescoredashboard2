import './Settings.css';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { format } from 'date-fns';
import {
  User, Mail, Globe, FileText, Bell, Shield, Crown,
  Edit3, Save, X, Lock, CreditCard, Star, Search
} from 'lucide-react';
import { useFavoriteTeams } from '../hooks/useFavoriteTeams';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { getKnownTeams } from '../data/sportsData';
import { normalizeTeamName } from '../services/matchAlerts';
import { ReferralsSection } from '../components/ReferralsSection';
import { supabase } from '@/lib/supabase';

export function Settings() {
  const { user, updateProfile } = useAuth();
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{message:string; error:boolean} | null>(null);
  const { favorites, isFavorite, toggleFavorite, clearFavorites } = useFavoriteTeams();
  const push = usePushNotifications();
  const [teamSearch, setTeamSearch] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ message: string; error: boolean } | null>(null);

  const knownTeams = useMemo(() => getKnownTeams(), []);
  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return knownTeams;
    return knownTeams.filter((t) => t.toLowerCase().includes(q));
  }, [knownTeams, teamSearch]);
  const [form, setForm] = useState({
    name: user?.name || '',
    country: user?.country || '',
    bio: user?.bio || '',
  });

  if (!user) return null;

  const expiry = user.plan_expires_at ? new Date(user.plan_expires_at) : null;
  const validExpiry = expiry && Number.isFinite(expiry.getTime()) ? expiry : null;
  const hasPremium = user.plan === 'premium' && (!validExpiry || validExpiry.getTime() > Date.now());

  const handleSave = async () => {
    setSaving(true);
    setProfileFeedback(null);
    try {
      await updateProfile(form);
      setEditMode(false);
      setProfileFeedback({message: 'Profile updated successfully.', error:false});
    } catch (error) {
      setProfileFeedback({message: 'Could not save your profile. Please try again.', error:true});
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm({ name: user.name || '', country: user.country || '', bio: user.bio || '' });
    setEditMode(false);
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordFeedback({ message: 'Use at least 8 characters for your new password.', error: true });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ message: 'The passwords do not match.', error: true });
      return;
    }
    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordForm(false);
      setPasswordFeedback({ message: 'Password updated successfully.', error: false });
    } catch (error) {
      setPasswordFeedback({
        message: error instanceof Error ? error.message : 'Could not update your password. Please try again.',
        error: true,
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  const initials = (user.name || 'U').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="account-dashboard mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">Your account dashboard</p>
          <h1 className="section-title text-2xl text-foreground">Settings</h1>
          <p className="text-foreground mt-1">Your profile, match alerts, teams, and premium pass — in one place.</p>
        </div>
        {!editMode ? (
          <button
            onClick={() => { setEditMode(true); setProfileFeedback(null); }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors"
          >
            <Edit3 className="w-4 h-4" /> Edit Profile
          </button>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
            </button>
            <button
              onClick={handleCancel}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-surface-raised text-foreground rounded-lg text-sm font-medium hover:bg-muted transition-colors"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Account overview">
        <a href="#account-subscription" className="account-overview-card"><span>Current plan</span><strong>{hasPremium ? 'Premium pass' : 'Free plan'}</strong><small>View pass &amp; payments →</small></a>
        <a href="#account-favorites" className="account-overview-card"><span>Teams you follow</span><strong>{favorites.length}</strong><small>Manage your favourites →</small></a>
        <a href="#account-notifications" className="account-overview-card"><span>Browser alerts</span><strong>{!push.supported ? 'Unsupported' : push.permission === 'denied' ? 'Blocked' : push.enabled && push.permission === 'granted' ? 'On' : 'Off'}</strong><small>Notification preferences →</small></a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="account-sidebar min-w-0 space-y-4">
          {/* Avatar & Plan */}
          <div className="bg-card rounded-lg p-6 border border-border">
            <div className="flex flex-col items-center text-center">
              <div className="w-24 h-24 rounded-full bg-accent flex items-center justify-center text-accent-foreground text-3xl font-bold shadow-lg mb-4">
                {initials}
              </div>
              <h2 className="text-lg font-bold text-foreground">{user.name}</h2>
              <p className="text-sm text-foreground mb-3">{user.email}</p>
              {hasPremium ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-accent/10 text-accent text-sm font-medium rounded-full border border-accent/30">
                  <Crown className="w-3.5 h-3.5" /> Premium Member
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-surface-raised text-foreground text-sm font-medium rounded-full">
                  Free Tier
                </span>
              )}
              {hasPremium && validExpiry && (
                <p className="text-xs text-foreground mt-3">
                  Premium until {format(validExpiry, 'MMM d, yyyy')}
                </p>
              )}
            </div>
          </div>
          <nav aria-label="Account sections" className="account-section-nav">
            {[
              ['profile', '👤', 'Profile'], ['notifications', '🔔', 'Notifications'],
              ['favorites', '⭐', 'Favourite teams'], ['referrals', '🎁', 'Referrals'],
              ['security', '🔒', 'Security'], ['subscription', '💳', 'Premium pass'],
            ].map(([id, icon, label]) => <a key={id} href={`#account-${id}`}><span aria-hidden="true">{icon}</span>{label}<span aria-hidden="true">↗</span></a>)}
          </nav>
        </div>

        {/* Right Column */}
        <div className="min-w-0 lg:col-span-2 space-y-4">
          {/* Personal Info */}
          <div id="account-profile" className="bg-card rounded-lg p-6 border border-border">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-4">
              <User className="w-5 h-5 text-accent" /> Personal Information
            </h3>
            {profileFeedback && <p role={profileFeedback.error ? 'alert' : 'status'} className="mb-4 text-sm text-foreground">{profileFeedback.message}</p>}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2" htmlFor="account-name">Full Name</label>
                {editMode ? (
                  <input
                    type="text"
                    id="account-name"
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    disabled={saving}
                    className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-surface-raised text-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                  />
                ) : (
                  <p className="text-foreground font-medium">{user.name}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2">Email</label>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-foreground" />
                  <p className="text-foreground text-sm">{user.email}</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2" htmlFor="account-country">Country</label>
                {editMode ? (
                  <input
                    type="text"
                    id="account-country"
                    value={form.country}
                    onChange={e => setForm(f => ({ ...f, country: e.target.value }))}
                    disabled={saving}
                    className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-surface-raised text-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-foreground" />
                    <p className="text-foreground">{form.country || 'Not set'}</p>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-2" htmlFor="account-bio">Bio</label>
                {editMode ? (
                  <textarea
                    id="account-bio"
                    value={form.bio}
                    onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                    rows={3}
                    disabled={saving}
                    className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-surface-raised text-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent resize-none"
                  />
                ) : (
                  <p className="text-foreground text-sm flex items-start gap-2">
                    <FileText className="w-4 h-4 mt-0.5 text-foreground shrink-0" />
                    {form.bio || 'No bio set'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div id="account-notifications" className="bg-card rounded-lg p-6 border border-border">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-4">
              <Bell className="w-5 h-5 text-accent" /> Notification Preferences
            </h3>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Email and SMS match alerts are not available yet. Follow teams for in-app
                alerts, or enable browser notifications below while the site is open.
              </p>
              {/* Browser push lives outside edit mode: enabling it fires the
                  browser permission prompt, which is its own explicit gesture. */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">Push Notifications</p>
                  <p className="text-xs text-foreground">
                    {!push.supported
                      ? 'Not supported by this browser.'
                      : push.permission === 'denied'
                        ? 'Blocked — allow notifications in your browser site settings.'
                        : 'Browser alerts for followed teams when the tab is in the background.'}
                  </p>
                </div>
                <button
                  disabled={!push.supported || push.permission === 'denied'}
                  onClick={() => push.setEnabled(!push.enabled)}
                  aria-label="Background browser notifications"
                  aria-pressed={push.enabled}
                  className={`relative w-12 h-6 rounded-full transition-colors focus:outline-none ${push.enabled ? 'bg-accent' : 'bg-muted'} ${!push.supported || push.permission === 'denied' ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-foreground shadow transition-transform ${push.enabled ? 'translate-x-7' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Favorite Teams */}
          <div id="account-favorites" className="bg-card rounded-lg p-6 border border-border">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Star className="w-5 h-5 text-accent" /> Favorite Teams
              </h3>
              {favorites.length > 0 && (
                <button
                  onClick={clearFavorites}
                  className="text-xs text-foreground hover:text-destructive transition-colors"
                >
                  Clear all ({favorites.length})
                </button>
              )}
            </div>
            <p className="text-xs text-foreground mb-4">
              Follow teams to see their matches first on the dashboard and get in-app alerts
              when they go live, score, or finish.
            </p>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                aria-label="Search favourite teams"
                placeholder="Search teams..."
                className="w-full border border-border rounded-lg pl-9 pr-3 py-2 text-sm bg-surface-raised text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent"
              />
            </div>

            {favorites.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground mb-2">Following</p>
                <div className="flex flex-wrap gap-2">
                  {favorites.map((team) => (
                    <button
                      key={normalizeTeamName(team)}
                      onClick={() => toggleFavorite(team)}
                      aria-label={`Unfollow ${team}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/10 border border-accent/40 text-accent text-sm font-medium hover:bg-accent/20 transition-colors"
                    >
                      <Star className="w-3 h-3 fill-accent text-accent" />
                      {team}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="account-team-picker flex flex-wrap gap-2">
              {filteredTeams.map((team) => {
                const active = isFavorite(team);
                return (
                  <button
                    key={team}
                    aria-pressed={active}
                    onClick={() => toggleFavorite(team)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                      active
                        ? 'bg-accent/10 border-accent/40 text-accent'
                        : 'bg-surface border-border text-foreground hover:border-accent/40 hover:text-foreground'
                    }`}
                  >
                    {team}
                  </button>
                );
              })}
              {filteredTeams.length === 0 && (
                <p className="text-sm text-foreground">No teams match "{teamSearch}".</p>
              )}
            </div>
          </div>

          {/* Refer & Earn */}
          <div id="account-referrals"><ReferralsSection /></div>

          {/* Security */}
          <div id="account-security" className="bg-card rounded-lg p-6 border border-border">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-4">
              <Lock className="w-5 h-5 text-accent" /> Security
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 py-3 border-b border-border">
                <div>
                  <p className="text-sm font-medium text-foreground">Password</p>
                  <p className="text-xs text-foreground">Update the password for your signed-in account.</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowPasswordForm((value) => !value); setPasswordFeedback(null); }}
                  aria-expanded={showPasswordForm}
                  aria-controls={showPasswordForm ? 'change-password-form' : undefined}
                  className="px-3 py-1.5 text-sm font-medium text-accent hover:text-accent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {showPasswordForm ? 'Close' : 'Change'}
                </button>
              </div>
              {showPasswordForm && (
                <form id="change-password-form" onSubmit={handlePasswordChange} className="space-y-3 rounded-lg border border-border bg-surface p-4">
                  <div>
                    <label htmlFor="settings-new-password" className="mb-1 block text-sm text-foreground">New password</label>
                    <input
                      id="settings-new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      className="w-full rounded-lg border border-border bg-card px-3 py-2 text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-confirm-password" className="mb-1 block text-sm text-foreground">Confirm new password</label>
                    <input
                      id="settings-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className="w-full rounded-lg border border-border bg-card px-3 py-2 text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    />
                  </div>
                  <button type="submit" disabled={passwordSaving} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-foreground disabled:opacity-50">
                    {passwordSaving ? 'Updating…' : 'Update password'}
                  </button>
                </form>
              )}
              {passwordFeedback && (
                <p role={passwordFeedback.error ? 'alert' : 'status'} className={`text-sm ${passwordFeedback.error ? 'text-destructive' : 'text-accent'}`}>
                  {passwordFeedback.message}
                </p>
              )}
              <div className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-foreground">Two-Factor Authentication</p>
                  <p className="text-xs text-foreground">Not available yet for ScoreHub accounts.</p>
                </div>
                <span className="text-xs text-muted-foreground">Coming soon</span>
              </div>
            </div>
          </div>

          {/* Subscription */}
          <div id="account-subscription" className="bg-card rounded-lg p-6 border border-border">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-4">
              <CreditCard className="w-5 h-5 text-accent" /> Premium Pass
            </h3>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                {hasPremium ? (
                  <p className="text-sm text-foreground">
                    <span className="font-semibold text-accent">Premium pass active</span>
                    {validExpiry ? (
                      <> — expires {format(validExpiry, 'MMM d, yyyy, h:mm a')}</>
                    ) : <> — expiry time unavailable</>}
                  </p>
                ) : (
                  <p className="text-sm text-foreground">
                    You&apos;re on the <span className="font-semibold">free plan</span>. Upgrade for a 24-hour
                    premium pass to reveal pending prediction selections.
                  </p>
                )}
              </div>
              <Link
                to="/subscription"
                className="inline-flex items-center gap-2 shrink-0 px-4 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors"
              >
                <CreditCard className="w-4 h-4" />
                View Pass &amp; Payments
              </Link>
            </div>
          </div>


        </div>
      </div>
    </div>
  );
}
