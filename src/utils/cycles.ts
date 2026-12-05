import { ContributionFrequency, GroupScheduleSettings, SusuGroup } from '../types/susu';
import { addDays, formatDateStr } from './dates';

const DAY_MS = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type ScheduleKind = 'contribution' | 'payout';

function getFrequency(group: SusuGroup, kind: ScheduleKind): ContributionFrequency {
  return kind === 'contribution' ? group.contributionFrequency : group.payoutFrequency;
}

function getScheduleDays(group: SusuGroup, kind: ScheduleKind): string[] {
  return kind === 'contribution' ? group.contributionDays : group.payoutDays;
}

export function getFrequencyIntervalDays(frequency: ContributionFrequency): number {
  switch (frequency) {
    case 'every_2_days': return 2;
    case 'weekly': return 7;
    case 'biweekly': return 14;
    case 'monthly': return 30;
    case 'every_2_months': return 60;
    case 'custom': return 0;
  }
}

export function getFrequencyLabel(frequency: ContributionFrequency): string {
  switch (frequency) {
    case 'every_2_days': return 'Every 2 Days';
    case 'weekly': return 'Every Week';
    case 'biweekly': return 'Every 2 Weeks';
    case 'monthly': return 'Every Month';
    case 'every_2_months': return 'Every 2 Months';
    case 'custom': return 'Custom Schedule';
  }
}

export function getScheduleDescription(group: SusuGroup, kind: ScheduleKind = 'contribution'): string {
  const frequency = getFrequency(group, kind);
  if (frequency !== 'custom') return getFrequencyLabel(frequency);
  const days = getScheduleDays(group, kind);
  return days.length ? days.join(', ') : 'Custom Schedule';
}

function utcDateParts(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

function addCalendarMonths(date: string, months: number): string {
  const { year, month, day } = utcDateParts(date);
  const targetMonth = month - 1 + months;
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function isCustomDate(date: string, configuredDays: string[]): boolean {
  const current = new Date(`${date}T00:00:00.000Z`);
  const dayName = WEEKDAYS[current.getUTCDay()];
  const day = current.getUTCDate();
  const lastDay = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate();
  const suffix = day % 100 >= 11 && day % 100 <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] || 'th';
  return configuredDays.some((configured) => {
    const normalized = configured.trim().toLowerCase();
    return normalized === dayName.toLowerCase() ||
      normalized === `${day}${suffix}` ||
      (['last day', 'last', 'last day of month'].includes(normalized) && day === lastDay);
  });
}

export function getCycleDate(group: SusuGroup, cycleNumber: number, kind: ScheduleKind = 'contribution'): string {
  if (!Number.isInteger(cycleNumber) || cycleNumber < 1) {
    throw new Error('Cycle number must be a positive whole number.');
  }
  const frequency = getFrequency(group, kind);
  const startDate = group.startDate || group.cycleStartDate;
  if (frequency === 'every_2_days') return addDays(startDate, (cycleNumber - 1) * 2);
  if (frequency === 'weekly') return addDays(startDate, (cycleNumber - 1) * 7);
  if (frequency === 'biweekly') return addDays(startDate, (cycleNumber - 1) * 14);
  if (frequency === 'monthly') return addCalendarMonths(startDate, cycleNumber - 1);
  if (frequency === 'every_2_months') return addCalendarMonths(startDate, (cycleNumber - 1) * 2);

  const configuredDays = getScheduleDays(group, kind);
  if (!configuredDays.length) throw new Error(`Configure at least one ${kind} day for this custom schedule.`);
  const configured = new Set(configuredDays.map((day) => day.trim().toLowerCase()));
  const includesWeekday = WEEKDAYS.some((day) => configured.has(day.toLowerCase()));
  const maxSearchDays = Math.max(3660, cycleNumber * 32);
  let matches = 0;
  for (let offset = 0; offset < maxSearchDays; offset++) {
    const candidate = addDays(startDate, offset);
    if (isCustomDate(candidate, configuredDays)) {
      matches += 1;
      if (matches === cycleNumber) return candidate;
    }
    if (!includesWeekday && offset > 370 && matches < cycleNumber) {
      throw new Error(`The custom ${kind} dates could not be found.`);
    }
  }
  throw new Error('The custom schedule requires a longer date search than supported.');
}

export function getFirstCycleDate(group: SusuGroup, kind: ScheduleKind = 'contribution'): string {
  return getCycleDate(group, 1, kind);
}

export function isContributionPaymentDate(group: SusuGroup, date: string): boolean {
  return date >= getFirstCycleDate(group, 'contribution');
}

export function getUpcomingDailyDates(group: SusuGroup, fromDate: string, count: number): string[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error('The number of daily dates must be a non-negative whole number.');
  }
  const firstCycleDate = getFirstCycleDate(group);
  let date = fromDate < firstCycleDate ? firstCycleDate : fromDate;
  const dates: string[] = [];
  while (dates.length < count) {
    dates.push(date);
    date = addDays(date, 1);
  }
  return dates;
}

export function getCycleDailyAmountMinor(
  group: SusuGroup,
  amountPerCycle: number,
  date: string,
  kind: ScheduleKind = 'contribution'
): number {
  const totalMinor = Math.round(amountPerCycle * 100);
  if (!Number.isFinite(amountPerCycle) || amountPerCycle <= 0 || !Number.isSafeInteger(totalMinor)) {
    throw new Error('The amount per cycle must be a positive amount with at most two decimal places.');
  }

  let cycleStart = getFirstCycleDate(group, kind);
  if (date < cycleStart) return 0;
  let nextCycleStart = getNextCycleDate(group, cycleStart, kind);
  let iterations = 0;
  while (date >= nextCycleStart) {
    cycleStart = nextCycleStart;
    nextCycleStart = getNextCycleDate(group, cycleStart, kind);
    iterations += 1;
    if (iterations >= 10000) throw new Error('Schedule exceeds supported cycle count.');
  }

  const cycleDays = (Date.parse(`${nextCycleStart}T00:00:00.000Z`) - Date.parse(`${cycleStart}T00:00:00.000Z`)) / DAY_MS;
  const dayIndex = (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${cycleStart}T00:00:00.000Z`)) / DAY_MS;
  if (!Number.isInteger(cycleDays) || cycleDays < 1 || !Number.isInteger(dayIndex) || dayIndex < 0) {
    throw new Error('The contribution date does not fall within a valid cycle.');
  }

  const baseAmountMinor = Math.floor(totalMinor / cycleDays);
  const extraCentCount = totalMinor % cycleDays;
  return baseAmountMinor + (dayIndex < extraCentCount ? 1 : 0);
}

export function getNextCycleDate(group: SusuGroup, afterDate: string, kind: ScheduleKind = 'contribution'): string {
  const frequency = getFrequency(group, kind);
  if (frequency === 'every_2_days') return addDays(afterDate, 2);
  if (frequency === 'weekly') return addDays(afterDate, 7);
  if (frequency === 'biweekly') return addDays(afterDate, 14);
  if (frequency === 'monthly' || frequency === 'every_2_months') {
    const intervalMonths = frequency === 'monthly' ? 1 : 2;
    const startDate = group.startDate || group.cycleStartDate;
    const [startYear, startMonth] = startDate.split('-').map(Number);
    const [afterYear, afterMonth] = afterDate.split('-').map(Number);
    const elapsedMonths = (afterYear - startYear) * 12 + afterMonth - startMonth;
    const firstCandidate = Math.max(1, Math.floor(elapsedMonths / intervalMonths));
    for (let cycleNumber = firstCandidate; cycleNumber < firstCandidate + 3; cycleNumber++) {
      const candidate = getCycleDate(group, cycleNumber + 1, kind);
      if (candidate > afterDate) return candidate;
    }
    throw new Error('Could not find the next monthly cycle date.');
  }

  const configuredDays = getScheduleDays(group, kind);
  if (!configuredDays.length) throw new Error(`Configure at least one ${kind} day for this custom schedule.`);
  for (let offset = 1; offset <= 370; offset++) {
    const candidate = addDays(afterDate, offset);
    if (isCustomDate(candidate, configuredDays)) return candidate;
  }
  throw new Error('No matching custom schedule date found in the next year.');
}

export function getNextCycleDateOnOrAfter(group: SusuGroup, fromDate: string, kind: ScheduleKind = 'contribution'): string {
  const frequency = getFrequency(group, kind);
  const startDate = group.startDate || group.cycleStartDate;
  if (fromDate <= startDate) return getCycleDate(group, 1, kind);

  if (frequency === 'every_2_days' || frequency === 'weekly' || frequency === 'biweekly') {
    const interval = getFrequencyIntervalDays(frequency);
    const elapsedDays = (Date.parse(`${fromDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) / DAY_MS;
    return getCycleDate(group, Math.ceil(elapsedDays / interval) + 1, kind);
  }
  if (frequency === 'monthly' || frequency === 'every_2_months') {
    for (let cycleNumber = 1; cycleNumber < 10000; cycleNumber++) {
      const date = getCycleDate(group, cycleNumber, kind);
      if (date >= fromDate) return date;
    }
    throw new Error('Could not find a future monthly cycle date.');
  }
  for (let offset = 0; offset <= 370; offset++) {
    const date = addDays(fromDate, offset);
    if (isCustomDate(date, getScheduleDays(group, kind))) return date;
  }
  throw new Error('No matching custom schedule date found in the next year.');
}

export function countCycleDatesBetween(
  group: SusuGroup,
  afterDate: string | null,
  throughDate: string,
  kind: ScheduleKind = 'contribution'
): number {
  const firstPossibleDate = afterDate
    ? addDays(afterDate, 1)
    : group.startDate || group.cycleStartDate;
  if (throughDate < firstPossibleDate) return 0;

  let date = getNextCycleDateOnOrAfter(group, firstPossibleDate, kind);
  let count = 0;
  while (date <= throughDate) {
    count += 1;
    date = getNextCycleDate(group, date, kind);
    if (count > 10000) throw new Error('Schedule exceeds supported cycle count.');
  }
  return count;
}

export function getUpcomingCycleDates(
  group: SusuGroup,
  paidDates: string[],
  throughDate = formatDateStr(new Date()),
  futureCycles = 2,
  kind: ScheduleKind = 'contribution',
  maxDates = 7
): string[] {
  const paid = new Set(paidDates);
  const today = new Date(`${throughDate}T00:00:00.000Z`);
  const firstDate = group.startDate || group.cycleStartDate;
  const dates: string[] = [];
  let date = firstDate;
  let iterations = 0;

  while (iterations < 10000) {
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (parsedDate.getTime() > today.getTime() && futureCycles <= 0) break;
    if (!paid.has(date)) {
      dates.push(date);
      if (dates.length >= maxDates) break;
    }
    if (parsedDate.getTime() > today.getTime() && dates.filter((item) => item > throughDate).length >= futureCycles) break;
    date = getNextCycleDate(group, date, kind);
    iterations += 1;
  }
  if (iterations >= 10000) throw new Error('Schedule exceeds supported cycle count.');
  return dates;
}

export function normalizeGroupSchedule<T extends Partial<GroupScheduleSettings>>(settings: T, startDate: string): T & GroupScheduleSettings {
  const frequency = settings.contributionFrequency || 'weekly';
  const payoutFrequency = settings.payoutFrequency || frequency;
  return {
    ...settings,
    contributionFrequency: frequency,
    contributionIntervalDays: settings.contributionIntervalDays ?? getFrequencyIntervalDays(frequency),
    contributionDays: settings.contributionDays || [],
    payoutFrequency,
    payoutIntervalDays: settings.payoutIntervalDays ?? getFrequencyIntervalDays(payoutFrequency),
    payoutDays: settings.payoutDays || (payoutFrequency === frequency ? settings.contributionDays || [] : []),
    contributionTime: settings.contributionTime || '',
    startDate
  } as T & GroupScheduleSettings;
}

export function getFrequencyDaysLabel(frequency: ContributionFrequency): string {
  return frequency === 'custom' ? 'scheduled date' : getFrequencyLabel(frequency).replace('Every ', 'every ').toLowerCase();
}

export function isCycleDue(group: SusuGroup, date: string, kind: ScheduleKind = 'contribution'): boolean {
  const frequency = getFrequency(group, kind);
  const startDate = group.startDate || group.cycleStartDate;
  if (date < startDate) return false;
  if (frequency === 'custom') return isCustomDate(date, getScheduleDays(group, kind));
  const interval = getFrequencyIntervalDays(frequency);
  if (frequency === 'monthly' || frequency === 'every_2_months') {
    let cycle = 1;
    while (cycle < 10000) {
      const cycleDate = getCycleDate(group, cycle, kind);
      if (cycleDate === date) return true;
      if (cycleDate > date) return false;
      cycle += 1;
    }
    return false;
  }
  const start = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const current = new Date(`${date}T00:00:00.000Z`).getTime();
  return interval > 0 && (current - start) % (interval * DAY_MS) === 0;
}
