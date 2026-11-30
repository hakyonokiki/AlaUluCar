export const monthsInYear = 12;
export const maxExperienceYears = 10;
export const maxExperienceMonths = maxExperienceYears * monthsInYear;

export const experienceOptions = [
  ...Array.from({ length: monthsInYear }, (_, i) => i),
  ...Array.from({ length: maxExperienceYears }, (_, i) => (i + 1) * monthsInYear)
];

const plural = new Intl.PluralRules('ru');
const monthNames = { one: 'месяц', few: 'месяца', many: 'месяцев' };
const yearNames = { one: 'год', few: 'года', many: 'лет' };

export function experienceText(months) {
  if (months === 0) return 'Без опыта';
  if (months < monthsInYear) return `${months} ${monthNames[plural.select(months)]}`;
  const years = months / monthsInYear;
  return `${years} ${yearNames[plural.select(years)]}`;
}

export function profileExperience(profile) {
  if (profile?.experience_months != null) return profile.experience_months;
  if (profile?.experience == null) return null;
  return Math.min(profile.experience, maxExperienceYears) * monthsInYear;
}
