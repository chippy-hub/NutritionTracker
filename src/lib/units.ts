export function kgToLbs(kg: number): number {
  return Math.round(kg * 2.20462 * 10) / 10;
}

export function lbsToKg(lbs: number): number {
  return Math.round((lbs / 2.20462) * 100) / 100;
}

export function formatWeight(kg: number, unitSystem: 'imperial' | 'metric'): string {
  if (unitSystem === 'imperial') {
    return `${kgToLbs(kg).toFixed(1)} lb`;
  }
  return `${kg.toFixed(1)} kg`;
}

export function mlToOz(ml: number): number {
  return Math.round(ml / 29.5735);
}

export function formatWater(ml: number, unitSystem: 'imperial' | 'metric'): string {
  if (unitSystem === 'imperial') {
    return `${mlToOz(ml)} oz`;
  }
  return ml >= 1000 ? `${(ml / 1000).toFixed(2).replace(/\.00$/, '')} L` : `${ml} ml`;
}

export function dietProfileLabel(profile: string): string {
  switch (profile) {
    case 'plant_anti_inflammatory':
      return 'Plant-Based & Anti-Inflammatory';
    case 'high_protein':
      return 'High-Protein';
    case 'mediterranean':
      return 'Mediterranean';
    case 'keto':
      return 'Ketogenic';
    default:
      return 'Balanced';
  }
}
