import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { format } from 'date-fns';
import {
  User, Mail, Globe, FileText, Bell, Shield, Crown,
  Edit3, Save, X, Lock, CreditCard, Webhook, Star, Search
} from 'lucide-react';
import { useFavoriteTeams } from '../hooks/useFavoriteTeams';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { getKnownTeams } from '../data/sportsData';
import { normalizeTeamName } from '../services/matchAlerts';
import { ReferralsSection } from '../components/ReferralsSection';

export function Settings() {
  const { user, updateProfile } = useAuth();
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const { favorites, isFavorite, toggleFavorite, clearFavorites } = useFavoriteTeams();
  const push = usePushNotifications();
  const [teamSearch, setTeamSearch] = useState('');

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
  const [notifs, setNotifs] = useState(user?.preferences || {
    email_notifications: true,
    push_notifications: true,
    sms_notifications: false,
    favorite_teams: [],
    favorite_leagues: [],
    dark_mode: false,
    language: 'en',
  });

  if (!user) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateProfile({
        ...form,
        preferences: {
          email_notifications: notifs.email_notifications,
          sms_notifications: notifs.sms_notifications,
        },
      });
      setEditMode(false);
    } catch (error) {
      console.error('Failed to update profile:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm({ name: user.name || '', country: user.country || '', bio: user.bio || '' });
    setNotifs(user.preferences || {
      email_notifications: true,
      push_notifications: true,
      sms_notifications: false,
      favorite_teams: [],
      favorite_leagues: [],
      dark_mode: false,
      language: 'en',
    });
    setEditMode(false);
  };

  const initials = (user.name || 'U').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="section-title text-2xl text-foreground">Settings</h1>
          <p className="text-slate-400 mt-1">Manage your account and preferences.</p>
        </div>
        {!editMode ? (
          <button
            onClick={() => setEditMode(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            <Edit3 className="w-4 h-4" /> Edit Profile
          </button>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
            </button>
            <button
              onClick={handleCancel}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 text-white rounded-lg text-sm font-medium hover:bg-slate-600 transition-colors"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="space-y-4">
          {/* Avatar & Plan */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <div className="flex flex-col items-center text-center">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-3xl font-bold shadow-lg mb-4">
                {initials}
              </div>
              <h2 className="text-lg font-bold text-white">{user.name}</h2>
              <p className="text-sm text-slate-400 mb-3">{user.email}</p>
              {user.plan === 'premium' ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-amber-500/20 text-amber-400 text-sm font-medium rounded-full border border-amber-500/30">
                  <Crown className="w-3.5 h-3.5" /> Premium Member
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-slate-700 text-slate-300 text-sm font-medium rounded-full">
                  Free Tier
                </span>
              )}
              {user.plan_expires_at && (
                <p className="text-xs text-slate-400 mt-3">
                  Premium until {format(new Date(user.plan_expires_at), 'MMM d, yyyy')}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-2 space-y-4">
          {/* Personal Info */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <User className="w-5 h-5 text-blue-400" /> Personal Information
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Full Name</label>
                {editMode ? (
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full border border-slate-600 rounded-lg px-3 py-2 text-sm bg-slate-700 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                ) : (
                  <p className="text-white font-medium">{user.name}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Email</label>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-500" />
                  <p className="text-slate-300 text-sm">{user.email}</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Country</label>
                {editMode ? (
                  <input
                    type="text"
                    value={form.country}
                    onChange={e => setForm(f => ({ ...f, country: e.target.value }))}
                    className="w-full border border-slate-600 rounded-lg px-3 py-2 text-sm bg-slate-700 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-slate-500" />
                    <p className="text-slate-300">{form.country || 'Not set'}</p>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Bio</label>
                {editMode ? (
                  <textarea
                    value={form.bio}
                    onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                    rows={3}
                    className="w-full border border-slate-600 rounded-lg px-3 py-2 text-sm bg-slate-700 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
                  />
                ) : (
                  <p className="text-slate-300 text-sm flex items-start gap-2">
                    <FileText className="w-4 h-4 mt-0.5 text-slate-500 shrink-0" />
                    {form.bio || 'No bio set'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <Bell className="w-5 h-5 text-blue-400" /> Notification Preferences
            </h3>
            <div className="space-y-4">
              {[
                { key: 'email_notifications' as const, label: 'Email Alerts', desc: 'Get updates sent to your email.' },
                { key: 'sms_notifications' as const, label: 'SMS Alerts', desc: 'Receive urgent updates via SMS.' },
              ].map(item => (
                <div key={item.key} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-200">{item.label}</p>
                    <p className="text-xs text-slate-400">{item.desc}</p>
                  </div>
                  <button
                    disabled={!editMode}
                    onClick={() => editMode && setNotifs(n => ({ ...n, [item.key]: !n[item.key] }))}
                    className={`relative w-12 h-6 rounded-full transition-colors focus:outline-none ${notifs[item.key] ? 'bg-blue-600' : 'bg-slate-600'} ${!editMode ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${notifs[item.key] ? 'translate-x-7' : 'translate-x-1'}`} />
                  </button>
                </div>
              ))}
              {/* Browser push lives outside edit mode: enabling it fires the
                  browser permission prompt, which is its own explicit gesture. */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-200">Push Notifications</p>
                  <p className="text-xs text-slate-400">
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
                  className={`relative w-12 h-6 rounded-full transition-colors focus:outline-none ${push.enabled ? 'bg-blue-600' : 'bg-slate-600'} ${!push.supported || push.permission === 'denied' ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${push.enabled ? 'translate-x-7' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Favorite Teams */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Star className="w-5 h-5 text-yellow-400" /> Favorite Teams
              </h3>
              {favorites.length > 0 && (
                <button
                  onClick={clearFavorites}
                  className="text-xs text-slate-400 hover:text-red-400 transition-colors"
                >
                  Clear all ({favorites.length})
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Follow teams to see their matches first on the dashboard and get in-app alerts
              when they go live, score, or finish.
            </p>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search teams..."
                className="w-full border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-sm bg-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {favorites.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Following</p>
                <div className="flex flex-wrap gap-2">
                  {favorites.map((team) => (
                    <button
                      key={normalizeTeamName(team)}
                      onClick={() => toggleFavorite(team)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600/20 border border-blue-500/40 text-blue-300 text-sm font-medium hover:bg-blue-600/30 transition-colors"
                    >
                      <Star className="w-3 h-3 fill-blue-400 text-blue-400" />
                      {team}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {filteredTeams.map((team) => {
                const active = isFavorite(team);
                return (
                  <button
                    key={team}
                    onClick={() => toggleFavorite(team)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                      active
                        ? 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                        : 'bg-slate-700/60 border-slate-600 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {team}
                  </button>
                );
              })}
              {filteredTeams.length === 0 && (
                <p className="text-sm text-slate-500">No teams match "{teamSearch}".</p>
              )}
            </div>
          </div>

          {/* Refer & Earn */}
          <ReferralsSection />

          {/* Security */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <Lock className="w-5 h-5 text-blue-400" /> Security
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between py-3 border-b border-slate-700">
                <div>
                  <p className="text-sm font-medium text-slate-200">Password</p>
                  <p className="text-xs text-slate-400">Change your account password</p>
                </div>
                <button className="px-3 py-1.5 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors">
                  Change
                </button>
              </div>
              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-slate-200">Two-Factor Authentication</p>
                  <p className="text-xs text-slate-400">Add extra security to your account</p>
                </div>
                <button className="px-3 py-1.5 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors">
                  Enable
                </button>
              </div>
            </div>
          </div>

          {/* Subscription */}
          <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <CreditCard className="w-5 h-5 text-blue-400" /> Subscription
            </h3>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                {user.plan === 'premium' ? (
                  <p className="text-sm text-slate-200">
                    <span className="font-semibold text-amber-400">Premium pass active</span>
                    {user.plan_expires_at && (
                      <> — expires {format(new Date(user.plan_expires_at), 'MMM d, yyyy, h:mm a')}</>
                    )}
                  </p>
                ) : (
                  <p className="text-sm text-slate-200">
                    You&apos;re on the <span className="font-semibold">free plan</span>. Upgrade for a 24-hour
                    premium pass with unlimited predictions.
                  </p>
                )}
              </div>
              <Link
                to="/subscription"
                className="inline-flex items-center gap-2 shrink-0 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                <CreditCard className="w-4 h-4" />
                {user.plan === 'premium' ? 'Manage Subscription' : 'View Plans'}
              </Link>
            </div>
          </div>

          {/* Developer tools (dev builds only) */}
          {import.meta.env.DEV && (
            <div className="bg-slate-800 rounded-lg p-6 border border-slate-700">
              <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
                <Webhook className="w-5 h-5 text-blue-400" /> Developer Tools
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-slate-400">Paystack webhook simulator for local testing.</p>
                <Link
                  to="/webhook"
                  className="inline-flex items-center gap-2 shrink-0 px-4 py-2 rounded-lg bg-slate-700 text-white text-sm font-medium hover:bg-slate-600 transition-colors"
                >
                  <Webhook className="w-4 h-4" />
                  Webhook Simulator
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
