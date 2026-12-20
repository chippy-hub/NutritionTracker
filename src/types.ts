export type DietProfile =
  | 'balanced'
  | 'plant_anti_inflammatory'
  | 'high_protein'
  | 'mediterranean'
  | 'keto';

export type GoalType = 'lose' | 'maintain' | 'gain';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface User {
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
  sex: 'male' | 'female' | 'other' | null;
  share_life_score: boolean;
  health_sync_token: string;
  dark_mode: boolean;
  created_at: string;
}

export interface FoodItem {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  serving_size: number;
  serving_unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar?: number;
  sodium_mg?: number;
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
  source: string;
}

export interface FoodLogEntry {
  id: string;
  log_date: string;
  meal_type: MealType;
  name: string;
  brand: string | null;
  servings: number;
  serving_label: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  is_plant_based: number;
  is_anti_inflammatory: number;
  source: string;
  photo_path: string | null;
  logged_at: string;
}

export interface SavedCombo {
  id: string;
  name: string;
  icon: string;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  is_plant_based: number;
  is_anti_inflammatory: number;
  is_pinned: number;
  use_count: number;
}

export interface DiaryResponse {
  date: string;
  logs: FoodLogEntry[];
  totals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  budget: {
    base_calories: number;
    watch_bonus_calories: number;
    effective_calories: number;
    remaining_calories: number;
  };
  habits: {
    water_ml: number;
    effective_water_ml: number;
    fruits_count: number;
    veggies_count: number;
    fasting_start_at: string | null;
    fasting_end_at: string | null;
  };
  watch: {
    active_calories: number;
    basal_calories: number;
    steps: number;
    exercise_minutes: number;
    resting_hr: number | null;
    sleep_hours: number | null;
    synced_at: string;
    workouts: Array<{ name: string; duration_min: number; calories: number }>;
  } | null;
  combos: SavedCombo[];
}

export interface Recipe {
  id: string;
  user_id: string;
  author_name: string;
  household_id: string | null;
  visibility: 'private' | 'household' | 'group';
  title: string;
  description: string | null;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  diet_tags: string[];
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
  calories_per_serving: number;
  protein_per_serving: number;
  carbs_per_serving: number;
  fat_per_serving: number;
  fiber_per_serving: number;
  ingredients: Array<{ name: string; quantity: string; category: string }>;
  instructions: string[];
  source_url: string | null;
}

export interface GroceryItem {
  id: string;
  name: string;
  quantity: string | null;
  category: string;
  checked: number;
}

export interface ProgressOverview {
  lifeScore: {
    score: number;
    tier: string;
    daysLogged: number;
    streak: number;
    pillars: Array<{
      key: string;
      label: string;
      score: number;
      maxScore: number;
      detail: string;
    }>;
    weeklyTips: string[];
  };
  weightTrend: Array<{
    id: string;
    log_date: string;
    weight_kg: number;
    trend_kg: number;
    body_fat_pct: number | null;
    waist_cm: number | null;
    source: string;
  }>;
  measurements: Array<{
    id: string;
    log_date: string;
    weight_kg: number | null;
    body_fat_pct: number | null;
    waist_cm: number | null;
    source: string;
    notes: string | null;
  }>;
  calorieHistory: Array<{
    log_date: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  }>;
  watchHistory: Array<{
    log_date: string;
    active_calories: number;
    steps: number;
    exercise_minutes: number;
    resting_hr: number | null;
    sleep_hours: number | null;
  }>;
  groupCheers: Array<{
    id: string;
    name: string;
    isMe: boolean;
    score: number;
    tier: string;
    streak: number;
    diet_profile: DietProfile;
  }>;
}
