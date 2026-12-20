import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Home,
  KeyRound,
  Leaf,
  LogOut,
  RefreshCw,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  User as UserIcon,
  Watch,
} from 'lucide-react';
import { api } from '../lib/api';
import type { DietProfile, GoalType, User } from '../types';

interface ProfilePageProps {
  user: User;
  onUserUpdated: (u: User) => void;
  onLogout: () => void;
  focusWatchSection?: boolean;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onUserUpdated,
  onLogout,
  focusWatchSection,
}) => {
  const [calorieTarget, setCalorieTarget] = useState(user.calorie_target);
  const [proteinTarget, setProteinTarget] = useState(user.protein_target);
  const [carbsTarget, setCarbsTarget] = useState(user.carbs_target);
  const [fatTarget, setFatTarget] = useState(user.fat_target);
  const [fiberTarget, setFiberTarget] = useState(user.fiber_target);
  const [dietProfile, setDietProfile] = useState<DietProfile>(user.diet_profile);
  const [goalType, setGoalType] = useState<GoalType>(user.goal_type);
  const [watchPct, setWatchPct] = useState(user.add_watch_calories_pct);
  const [fastingEnabled, setFastingEnabled] = useState(user.fasting_enabled);
  const [unitSystem, setUnitSystem] = useState<'imperial' | 'metric'>(user.unit_system);
  const [shareLifeScore, setShareLifeScore] = useState(user.share_life_score);
  const [darkMode, setDarkMode] = useState(user.dark_mode);
  const [saving, setSaving] = useState(false);

  // Apple Health Sync
  const [healthStatus, setHealthStatus] = useState<{
    syncToken: string;
    lastSyncedAt: string | null;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showWatchGuide, setShowWatchGuide] = useState(Boolean(focusWatchSection));
  const [testingWatch, setTestingWatch] = useState(false);

  // Household
  const [household, setHousehold] = useState<{
    household: { id: string; name: string; join_code: string } | null;
    members: Array<{ id: string; name: string; diet_profile: string }>;
  } | null>(null);
  const [newHouseName, setNewHouseName] = useState('');
  const [joinCode, setJoinCode] = useState('');

  // Admin: Invites & AI Settings
  const [invites, setInvites] = useState<
    Array<{ code: string; label: string | null; used_by: string | null; used_by_name: string | null }>
  >([]);
  const [inviteLabel, setInviteLabel] = useState('');
  const [aiStatus, setAiStatus] = useState<{
    configured: boolean;
    maskedKey: string | null;
    model: string;
    fromEnv: boolean;
  } | null>(null);
  const [openRouterKey, setOpenRouterKey] = useState('');
  const [openRouterModel, setOpenRouterModel] = useState('google/gemini-2.5-flash');
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadExtras = () => {
    api<{ syncToken: string; lastSyncedAt: string | null }>('/api/health-sync/status')
      .then(setHealthStatus)
      .catch(() => undefined);
    api<NonNullable<typeof household>>('/api/profile/household')
      .then(setHousehold)
      .catch(() => undefined);

    if (user.role === 'admin') {
      api<{ invites: typeof invites }>('/api/auth/invites')
        .then((r) => setInvites(r.invites))
        .catch(() => undefined);
      api<NonNullable<typeof aiStatus>>('/api/profile/ai-settings')
        .then((r) => {
          setAiStatus(r);
          setOpenRouterModel(r.model);
        })
        .catch(() => undefined);
    }
  };

  useEffect(() => {
    loadExtras();
  }, [user.id, user.household_id]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value).catch(() => undefined);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          calorie_target: Number(calorieTarget),
          protein_target: Number(proteinTarget),
          carbs_target: Number(carbsTarget),
          fat_target: Number(fatTarget),
          fiber_target: Number(fiberTarget),
          diet_profile: dietProfile,
          goal_type: goalType,
          add_watch_calories_pct: Number(watchPct),
          fasting_enabled: fastingEnabled,
          unit_system: unitSystem,
          share_life_score: shareLifeScore,
          dark_mode: darkMode,
        }),
      });
      onUserUpdated(res.user);
      notify('Profile & targets saved!');
    } finally {
      setSaving(false);
    }
  };

  const syncToken = healthStatus?.syncToken || user.health_sync_token;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';
  const webhookUrl = `${origin}/api/health-sync/apple?token=${syncToken}`;
  const summaryUrl = `${origin}/api/health-sync/summary?token=${syncToken}`;

  return (
    <div className="space-y-4 pb-28">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
              {user.name}
            </h1>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              {user.email}
              {user.role === 'admin' && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                  Admin
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>

      {/* Apple Health & Apple Watch Sync Panel */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-emerald-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Watch className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Apple Health & Watch Sync
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {healthStatus?.lastSyncedAt
                  ? `Last synced: ${new Date(healthStatus.lastSyncedAt).toLocaleString()}`
                  : 'Ready to connect via Health Auto Export or Apple Shortcuts'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowWatchGuide((v) => !v)}
            className="text-xs font-semibold text-emerald-600"
          >
            {showWatchGuide ? 'Hide Guide' : 'Setup Guide'}
          </button>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-slate-500">Personal Webhook URL</div>
          <div className="flex gap-2">
            <input
              readOnly
              value={webhookUrl}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={() => copyText('webhook', webhookUrl)}
              className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
            >
              {copiedField === 'webhook' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={testingWatch}
            onClick={async () => {
              setTestingWatch(true);
              try {
                await api('/api/health-sync/test', { method: 'POST' });
                loadExtras();
                notify('Test Apple Watch activity synced for today!');
              } finally {
                setTestingWatch(false);
              }
            }}
            className="flex-1 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
          >
            {testingWatch ? 'Syncing...' : 'Send Test Watch Sync'}
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await api<{ user: User }>('/api/health-sync/regenerate-token', {
                method: 'POST',
              });
              onUserUpdated(res.user);
              loadExtras();
              notify('Sync token regenerated');
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> New Key
          </button>
        </div>

        {showWatchGuide && (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2.5">
            <div>
              <strong className="text-slate-900 dark:text-white">
                Option 1: Health Auto Export (Hands-Free Automatic Sync)
              </strong>
              <ol className="list-decimal pl-4 mt-1 space-y-0.5 text-[11px]">
                <li>Install <em>Health Auto Export</em> on iPhone and create a REST API Automation.</li>
                <li>Paste your <strong>Personal Webhook URL</strong> above as the URL (Method: POST, Format: JSON).</li>
                <li>Select metrics: Active Energy, Basal Energy, Steps, Exercise Time, Weight, Workouts.</li>
                <li>Set sync cadence (e.g., every 1–2 hours). Your Watch data flows in automatically!</li>
              </ol>
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
              <strong className="text-slate-900 dark:text-white">
                Option 2: Free Apple Shortcuts Automation (2-Way Sync)
              </strong>
              <p className="text-[11px] mt-1">
                Create a daily iOS Personal Automation that reads Health samples (Steps, Active Energy, Weight) and sends a POST JSON request to your webhook URL, or calls <code className="px-1 bg-slate-200 dark:bg-slate-700 rounded">GET</code> on your Summary URL below to write logged calories &amp; water back to Apple Health:
              </p>
              <div className="flex gap-1.5 mt-1.5">
                <input
                  readOnly
                  value={summaryUrl}
                  className="flex-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 text-[10px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => copyText('summary', summaryUrl)}
                  className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] font-semibold"
                >
                  {copiedField === 'summary' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Targets & Preferences Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-4"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <UserIcon className="w-4 h-4 text-emerald-600" /> Goals & Diet Profile
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Eating Style
            </label>
            <select
              value={dietProfile}
              onChange={(e) => setDietProfile(e.target.value as DietProfile)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            >
              <option value="plant_anti_inflammatory">Plant-Based & Anti-Inflam</option>
              <option value="high_protein">High-Protein</option>
              <option value="balanced">Balanced</option>
              <option value="mediterranean">Mediterranean</option>
              <option value="keto">Keto</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Goal</label>
            <select
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as GoalType)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            >
              <option value="lose">Lose Weight</option>
              <option value="maintain">Maintain</option>
              <option value="gain">Build Muscle</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <label>
            Calories
            <input
              type="number"
              value={calorieTarget}
              onChange={(e) => setCalorieTarget(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            />
          </label>
          <label>
            Protein (g)
            <input
              type="number"
              value={proteinTarget}
              onChange={(e) => setProteinTarget(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            />
          </label>
          <label>
            Carbs (g)
            <input
              type="number"
              value={carbsTarget}
              onChange={(e) => setCarbsTarget(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            />
          </label>
          <label>
            Fat (g)
            <input
              type="number"
              value={fatTarget}
              onChange={(e) => setFatTarget(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            />
          </label>
          <label>
            Fiber (g)
            <input
              type="number"
              value={fiberTarget}
              onChange={(e) => setFiberTarget(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            />
          </label>
          <label>
            Watch Bonus %
            <select
              value={watchPct}
              onChange={(e) => setWatchPct(Number(e.target.value))}
              className="mt-1 w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold dark:text-white"
            >
              <option value={0}>0% (Off)</option>
              <option value={50}>50%</option>
              <option value={100}>100%</option>
            </select>
          </label>
        </div>

        <div className="space-y-2 pt-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700 dark:text-slate-300">Units</span>
            <select
              value={unitSystem}
              onChange={(e) => setUnitSystem(e.target.value as 'imperial' | 'metric')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold dark:text-white"
            >
              <option value="imperial">US (lb / oz / in)</option>
              <option value="metric">Metric (kg / ml / cm)</option>
            </select>
          </div>

          <label className="flex items-center justify-between py-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Intermittent Fasting Timer
            </span>
            <input
              type="checkbox"
              checked={fastingEnabled}
              onChange={(e) => setFastingEnabled(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>

          <label className="flex items-center justify-between py-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Share Weekly Life Score & Streak with Group
            </span>
            <input
              type="checkbox"
              checked={shareLifeScore}
              onChange={(e) => setShareLifeScore(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>

          <label className="flex items-center justify-between py-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">Dark Mode</span>
            <input
              type="checkbox"
              checked={darkMode}
              onChange={(e) => setDarkMode(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      {/* Household Sharing */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Home className="w-4 h-4 text-emerald-600" /> Household (Shared Recipes & Groceries)
        </h2>
        {household?.household ? (
          <div className="space-y-2.5">
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">
                  {household.household.name}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300 font-mono">
                  Join Code: {household.household.join_code}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyText('house', household.household!.join_code)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
              >
                {copiedField === 'house' ? 'Copied' : 'Copy Code'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {household.members.map((m) => (
                <span
                  key={m.id}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1"
                >
                  {m.diet_profile === 'plant_anti_inflammatory' && (
                    <Leaf className="w-3 h-3 text-emerald-600" />
                  )}
                  {m.name}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await api<{ user: User }>('/api/profile/household/leave', {
                  method: 'POST',
                });
                onUserUpdated(res.user);
                loadExtras();
              }}
              className="text-xs text-rose-500 font-semibold"
            >
              Leave Household
            </button>
          </div>
        ) : (
          <div className="space-y-2.5 text-xs">
            <p className="text-slate-500 dark:text-slate-400">
              Create a household for you &amp; Christy (or join one) to share recipes and grocery lists live.
            </p>
            <div className="flex gap-2">
              <input
                value={newHouseName}
                onChange={(e) => setNewHouseName(e.target.value)}
                placeholder="e.g. Tim & Christy's Kitchen"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newHouseName.trim()) return;
                  const res = await api<{ user: User }>('/api/profile/household/create', {
                    method: 'POST',
                    body: JSON.stringify({ name: newHouseName }),
                  });
                  onUserUpdated(res.user);
                  setNewHouseName('');
                  loadExtras();
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
              >
                Create
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="HOME-XXXXXX"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 uppercase dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!joinCode.trim()) return;
                  const res = await api<{ user: User }>('/api/profile/household/join', {
                    method: 'POST',
                    body: JSON.stringify({ joinCode }),
                  });
                  onUserUpdated(res.user);
                  setJoinCode('');
                  loadExtras();
                }}
                className="px-3.5 py-2 rounded-xl border border-emerald-600 text-emerald-600 font-semibold"
              >
                Join
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Admin Panels: Invites & OpenRouter */}
      {user.role === 'admin' && (
        <>
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Ticket className="w-4 h-4 text-emerald-600" /> Group Invites (Admin)
            </h2>
            <div className="flex gap-2 text-xs">
              <input
                value={inviteLabel}
                onChange={(e) => setInviteLabel(e.target.value)}
                placeholder="Label (e.g. Christy, Rob)"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  await api('/api/auth/invites', {
                    method: 'POST',
                    body: JSON.stringify({ label: inviteLabel }),
                  });
                  setInviteLabel('');
                  loadExtras();
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
              >
                Create Code
              </button>
            </div>

            <div className="space-y-1.5">
              {invites.map((inv) => (
                <div
                  key={inv.code}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {inv.code}
                    </span>
                    {inv.label && <span className="text-slate-500 ml-2">({inv.label})</span>}
                  </div>
                  {inv.used_by ? (
                    <span className="text-[11px] text-emerald-600 font-semibold">
                      Used by {inv.used_by_name}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(inv.code, inv.code)}
                        className="text-emerald-600 font-semibold"
                      >
                        {copiedField === inv.code ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/api/auth/invites/${inv.code}`, { method: 'DELETE' });
                          loadExtras();
                        }}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" /> OpenRouter AI Settings (Admin)
            </h2>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-600" />
              {aiStatus?.configured
                ? `Active (${aiStatus.maskedKey || 'configured'})`
                : 'Not configured — add your OpenRouter key to enable Photo, Voice, Label & Menu AI'}
            </div>
            <div className="space-y-2 text-xs">
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={openRouterKey}
                  onChange={(e) => setOpenRouterKey(e.target.value)}
                  placeholder="sk-or-v1-... (leave blank to keep current)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <input
                type="text"
                value={openRouterModel}
                onChange={(e) => setOpenRouterModel(e.target.value)}
                placeholder="google/gemini-2.5-flash"
                className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await api<NonNullable<typeof aiStatus>>('/api/profile/ai-settings', {
                    method: 'PUT',
                    body: JSON.stringify({
                      ...(openRouterKey.trim() ? { apiKey: openRouterKey.trim() } : {}),
                      model: openRouterModel.trim(),
                    }),
                  });
                  setAiStatus(res);
                  setOpenRouterKey('');
                  notify('OpenRouter settings updated');
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-semibold"
              >
                Save OpenRouter Config
              </button>
            </div>
          </section>
        </>
      )}

      {/* Export Backup */}
      <a
        href="/api/profile/export"
        className="w-full py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2"
      >
        <Download className="w-4 h-4 text-emerald-600" /> Export My Data Backup (JSON)
      </a>
    </div>
  );
};
