import { useEffect, useState } from 'react';
import { Award, ChefHat, Home, Plus, User as UserIcon } from 'lucide-react';
import { api, getLocalDateStr } from './lib/api';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { TodayPage } from './pages/TodayPage';
import { RecipesPage } from './pages/RecipesPage';
import { ProgressPage } from './pages/ProgressPage';
import { ProfilePage } from './pages/ProfilePage';
import { LogSheet } from './components/LogSheet';
import type { MealType, SavedCombo, User } from './types';

type Tab = 'today' | 'recipes' | 'progress' | 'profile';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [date, setDate] = useState(getLocalDateStr());
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [combos, setCombos] = useState<SavedCombo[]>([]);
  const [watchGuideFocus, setWatchGuideFocus] = useState(false);

  // LogSheet state
  const [logOpen, setLogOpen] = useState(false);
  const [logMeal, setLogMeal] = useState<MealType>('lunch');
  const [logMode, setLogMode] = useState<'search' | 'barcode' | 'photo' | 'voice'>('search');

  useEffect(() => {
    api<{ user: User }>('/api/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (user?.dark_mode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [user?.dark_mode]);

  useEffect(() => {
    if (user?.onboarded) {
      api<{ combos: SavedCombo[] }>('/api/foods/combos')
        .then((res) => setCombos(res.combos))
        .catch(() => undefined);
    }
  }, [user?.id, user?.onboarded, refreshSignal]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] dark:bg-slate-950 flex items-center justify-center text-sm text-emerald-700 font-semibold">
        Loading Cal-Track...
      </div>
    );
  }

  if (!user) {
    return <AuthPage onSuccess={(u) => setUser(u)} />;
  }

  if (!user.onboarded) {
    return <OnboardingPage user={user} onComplete={(u) => setUser(u)} />;
  }

  const openLogSheet = (
    meal: MealType = 'lunch',
    mode: 'search' | 'barcode' | 'photo' | 'voice' = 'search'
  ) => {
    setLogMeal(meal);
    setLogMode(mode);
    setLogOpen(true);
  };

  const handleToggleDarkMode = async () => {
    const next = !user.dark_mode;
    setUser({ ...user, dark_mode: next });
    await api<{ user: User }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ dark_mode: next }),
    }).then((res) => setUser(res.user));
  };

  const handleLogout = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setTab('today');
  };

  return (
    <div className="min-h-screen bg-[#F6FAF7] dark:bg-slate-950 text-slate-900 dark:text-slate-100 safe-top">
      <main className="max-w-lg mx-auto px-4 pt-3">
        {tab === 'today' && (
          <TodayPage
            user={user}
            date={date}
            onChangeDate={setDate}
            onOpenLog={openLogSheet}
            onOpenWatchSetup={() => {
              setWatchGuideFocus(true);
              setTab('profile');
            }}
            onToggleDarkMode={handleToggleDarkMode}
            refreshSignal={refreshSignal}
          />
        )}
        {tab === 'recipes' && (
          <RecipesPage
            user={user}
            date={date}
            onLoggedRecipe={() => {
              setRefreshSignal((s) => s + 1);
              setTab('today');
            }}
          />
        )}
        {tab === 'progress' && <ProgressPage user={user} date={date} />}
        {tab === 'profile' && (
          <ProfilePage
            user={user}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            focusWatchSection={watchGuideFocus}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 safe-bottom">
        <div className="max-w-lg mx-auto px-4 h-16 flex items-center justify-around">
          <button
            type="button"
            onClick={() => setTab('today')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${
              tab === 'today' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" />
            Today
          </button>

          <button
            type="button"
            onClick={() => setTab('recipes')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${
              tab === 'recipes' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <ChefHat className="w-5 h-5" />
            Recipes
          </button>

          <button
            type="button"
            onClick={() => openLogSheet('lunch', 'search')}
            aria-label="Log meal"
            className="-mt-6 w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/35 flex items-center justify-center active:scale-95 transition"
          >
            <Plus className="w-7 h-7" />
          </button>

          <button
            type="button"
            onClick={() => setTab('progress')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${
              tab === 'progress' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <Award className="w-5 h-5" />
            Progress
          </button>

          <button
            type="button"
            onClick={() => {
              setWatchGuideFocus(false);
              setTab('profile');
            }}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${
              tab === 'profile' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            Profile
          </button>
        </div>
      </nav>

      <LogSheet
        open={logOpen}
        date={date}
        initialMeal={logMeal}
        initialMode={logMode}
        user={user}
        combos={combos}
        onClose={() => setLogOpen(false)}
        onLogged={() => setRefreshSignal((s) => s + 1)}
      />
    </div>
  );
}
