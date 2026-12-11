export const ambulancePhone = '09XX-XXX-XXXX';

export const hospitals = ['GMA District Hospital', 'Cavite Medical Center', 'General Trias Medical Center', 'Other'];
export const hotlines = [
  { id: 'ambulance', label: 'Barangay Ambulance', number: ambulancePhone },
  { id: 'hall', label: 'Barangay Hall', number: '02-8123-4567' },
  { id: 'bfp', label: 'BFP (Fire)', number: '911' },
  { id: 'pnp', label: 'PNP (Police)', number: '911' },
  { id: 'hospital', label: 'Nearest Hospital', number: '02-8123-4567' },
  { id: '911', label: 'National Emergency', number: '911' },
];

export const reportCategories = [
  { id: 'disturbance', en: 'Disturbance', tl: 'Kaguluhan' },
  { id: 'streetlight', en: 'Damaged post / streetlight', tl: 'Sirang Poste / Ilaw' },
  { id: 'flooding', en: 'Flooding / clogged drainage', tl: 'Baha / Baradong Kanal' },
  { id: 'road', en: 'Damaged road', tl: 'Sirang Kalsada' },
  { id: 'garbage', en: 'Garbage / cleanliness', tl: 'Basura / Kalinisan' },
  { id: 'crime', en: 'Crime / suspicious activity', tl: 'Krimen / Kahina-hinalang Gawain' },
  { id: 'hazard', en: 'Fire / hazard', tl: 'Sunog / Panganib' },
  { id: 'animal', en: 'Stray animal', tl: 'Ligaw na Hayop' },
  { id: 'other', en: 'Other', tl: 'Iba pa' },
];

export const reportUrgencies = ['low', 'medium', 'high', 'emergency'];

const conditionLabels = {
  difficulty_breathing: 'Difficulty breathing',
  chest_pain: 'Chest pain',
  accident_injury: 'Accident / injury',
  pregnancy_labor: 'Pregnancy / labor',
  unconscious: 'Unconscious',
  stroke_symptoms: 'Stroke symptoms',
  fever_illness: 'Fever / illness',
  elderly_pwd: 'Elderly / PWD',
  other: 'Other',
};

export const conditions = [
  'difficulty_breathing', 'chest_pain', 'accident_injury', 'pregnancy_labor',
  'unconscious', 'stroke_symptoms', 'fever_illness', 'elderly_pwd', 'other',
];

export function formatCondition(condition) {
  const value = String(condition || '').trim();
  if (!value) return '';
  return conditionLabels[value.toLowerCase()]
    || value.replace(/[_-]+/g, ' ').toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
}
