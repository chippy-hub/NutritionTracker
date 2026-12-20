export type DietProfile =
  | 'balanced'
  | 'plant_anti_inflammatory'
  | 'high_protein'
  | 'mediterranean'
  | 'keto';

export type GoalType = 'lose' | 'maintain' | 'gain';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: 'admin' | 'member';
  household_id: string | null;
  onboarded: number;
  diet_profile: DietProfile;
  goal_type: GoalType;
  calorie_target: number;
  protein_target: number;
  carbs_target: number;
  fat_target: number;
  fiber_target: number;
  water_target_ml: number;
  fruit_target: number;
  veg_target: number;
  activity_level: string;
  add_watch_calories_pct: number;
  fasting_enabled: number;
  fasting_window_hours: number;
  unit_system: 'imperial' | 'metric';
  height_cm: number | null;
  birth_year: number | null;
  sex: string | null;
  share_life_score: number;
  health_sync_token: string;
  dark_mode: number;
  created_at: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  household_id: string | null;
  onboarded: boolean;
  diet_profile: DietProfile;
  goal_type: GoalType;
  calorie_target: number;
  protein_target: number;
  carbs_target: number;
  fat_target: number;
  fiber_target: number;
  water_target_ml: number;
  fruit_target: number;
  veg_target: number;
  activity_level: string;
  add_watch_calories_pct: number;
  fasting_enabled: boolean;
  fasting_window_hours: number;
  unit_system: 'imperial' | 'metric';
  height_cm: number | null;
  birth_year: number | null;
  sex: string | null;
  share_life_score: boolean;
  health_sync_token: string;
  dark_mode: boolean;
  created_at: string;
}

export function sanitizeUser(row: UserRow): SafeUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    household_id: row.household_id,
    onboarded: Boolean(row.onboarded),
    diet_profile: row.diet_profile,
    goal_type: row.goal_type,
    calorie_target: row.calorie_target,
    protein_target: row.protein_target,
    carbs_target: row.carbs_target,
    fat_target: row.fat_target,
    fiber_target: row.fiber_target,
    water_target_ml: row.water_target_ml,
    fruit_target: row.fruit_target,
    veg_target: row.veg_target,
    activity_level: row.activity_level,
    add_watch_calories_pct: row.add_watch_calories_pct,
    fasting_enabled: Boolean(row.fasting_enabled),
    fasting_window_hours: row.fasting_window_hours,
    unit_system: row.unit_system,
    height_cm: row.height_cm,
    birth_year: row.birth_year,
    sex: row.sex,
    share_life_score: Boolean(row.share_life_score),
    health_sync_token: row.health_sync_token,
    dark_mode: Boolean(row.dark_mode),
    created_at: row.created_at,
  };
}
