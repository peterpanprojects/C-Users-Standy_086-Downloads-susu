import { GroupMember, MemberSlot, PayoutScheduleWeek, PayoutWeekStatus } from '../types/susu';
import { addDays, formatDateStr } from './dates';

export function getSlotDailyAmount(slot: Pick<MemberSlot, 'amountPerWeek'>, date: string): number {
  const weeklyCents = Math.round(slot.amountPerWeek * 100);
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const mondayFirstDay = (weekday + 6) % 7;
  const baseCents = Math.floor(weeklyCents / 7);
  const extraCents = weeklyCents % 7;
  return (baseCents + (mondayFirstDay < extraCents ? 1 : 0)) / 100;
}

export function generateSlotPayoutSchedule(
  groupId: string,
  cycleStartDate: string,
  slots: MemberSlot[],
  members: GroupMember[]
): PayoutScheduleWeek[] {
  const activeSlots = slots.filter((slot) => slot.status !== 'defaulted');
  const totalWeeks = Math.max(1, activeSlots.length, ...activeSlots.map((slot) => slot.payoutWeek));
  const todayStr = formatDateStr(new Date());
  const schedule: PayoutScheduleWeek[] = [];

  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const weekStartDate = addDays(cycleStartDate, (weekNumber - 1) * 7);
    const weekEndDate = addDays(weekStartDate, 6);
    const weekSlots = activeSlots.filter((slot) => slot.payoutWeek === weekNumber);
    const statusForWeek = (): PayoutWeekStatus => {
      if (todayStr > weekEndDate) return 'overdue';
      if (todayStr >= weekStartDate && todayStr <= weekEndDate) return 'current';
      return 'upcoming';
    };

    if (weekSlots.length === 0) {
      schedule.push({
        id: `schedule-week-${weekNumber}`,
        groupId,
        memberId: '',
        memberName: 'Available Slot',
        weekNumber,
        weekStartDate,
        weekEndDate,
        status: statusForWeek(),
        expectedPoolAmount: 0,
        isAvailable: true
      });
      continue;
    }

    for (const slot of weekSlots) {
      const member = members.find((candidate) => candidate.id === slot.memberId);
      schedule.push({
        id: `schedule-slot-${slot.id}`,
        groupId,
        memberId: slot.memberId,
        memberName: member?.name || 'Unknown Member',
        slotId: slot.id,
        slotName: slot.slotName,
        amountPerWeek: slot.amountPerWeek,
        weekNumber,
        weekStartDate,
        weekEndDate,
        status: slot.status === 'paid_out' ? 'paid_out' : statusForWeek(),
        expectedPoolAmount: slot.amountPerWeek * totalWeeks,
        isAvailable: false
      });
    }
  }

  return schedule;
}

/**
 * Recalculate or generate N payout schedule weeks for a Susu Group
 */
export function generatePayoutSchedule(
  groupId: string,
  cycleStartDate: string,
  members: GroupMember[],
  fixedDailyAmount: number,
  cycleSlotsCount?: number
): PayoutScheduleWeek[] {
  const maxAssignedPos = members.length > 0
    ? Math.max(...members.map((m) => m.positionInRotation || 0), 0)
    : 0;

  // Cycle has at least 6 slots, or enough for all members plus open available slots
  const totalSlots = cycleSlotsCount || Math.max(maxAssignedPos + (maxAssignedPos < 8 ? 2 : 1), Math.max(members.length + 2, 6));

  const N = Math.max(members.length, 1);
  const expectedPoolAmount = fixedDailyAmount * 7 * N;
  const todayStr = formatDateStr(new Date());

  const weeks: PayoutScheduleWeek[] = [];

  for (let i = 0; i < totalSlots; i++) {
    const weekNumber = i + 1;
    const weekStartDate = addDays(cycleStartDate, i * 7);
    const weekEndDate = addDays(weekStartDate, 6);

    const assignedMember = members.find((m) => m.positionInRotation === weekNumber);

    let status: PayoutWeekStatus = 'upcoming';
    if (todayStr > weekEndDate) {
      status = 'paid_out';
    } else if (todayStr >= weekStartDate && todayStr <= weekEndDate) {
      status = 'current';
    } else {
      status = 'upcoming';
    }

    weeks.push({
      id: `schedule-week-${weekNumber}`,
      groupId,
      memberId: assignedMember ? assignedMember.id : '',
      memberName: assignedMember ? assignedMember.name : 'Available Slot',
      weekNumber,
      weekStartDate,
      weekEndDate,
      status,
      expectedPoolAmount,
      isAvailable: !assignedMember
    });
  }

  return weeks;
}

/**
 * Reorder members in rotation queue.
 * Only positions from active/current week onwards can be swapped.
 */
export function reorderRotationQueue(
  members: GroupMember[],
  fromIndex: number,
  toIndex: number,
  currentWeekIndex: number = 0
): GroupMember[] {
  // Disallow reordering locked past/current weeks
  if (fromIndex < currentWeekIndex || toIndex < currentWeekIndex) {
    return members;
  }

  const updated = [...members];
  const [movedItem] = updated.splice(fromIndex, 1);
  updated.splice(toIndex, 0, movedItem);

  return updated.map((member, idx) => ({
    ...member,
    positionInRotation: idx + 1
  }));
}

/**
 * Shuffle future rotation positions randomly
 */
export function shuffleFutureRotation(
  members: GroupMember[],
  currentWeekIndex: number = 0
): GroupMember[] {
  const lockedMembers = members.filter((_, idx) => idx < currentWeekIndex);
  const futureMembers = members.filter((_, idx) => idx >= currentWeekIndex);

  // Fisher-Yates shuffle for future members
  for (let i = futureMembers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [futureMembers[i], futureMembers[j]] = [futureMembers[j], futureMembers[i]];
  }

  const combined = [...lockedMembers, ...futureMembers];
  return combined.map((member, idx) => ({
    ...member,
    positionInRotation: idx + 1
  }));
}
