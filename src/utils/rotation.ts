import { GroupMember, MemberSlot, PayoutScheduleWeek, PayoutWeekStatus, SusuGroup } from '../types/susu';
import { addDays, formatDateStr } from './dates';
import { getCycleDailyAmountMinor, getCycleDate, getFirstCycleDate } from './cycles';

export function getSlotCycleAmount(slot: Pick<MemberSlot, 'amountPerCycle'>): number {
  return slot.amountPerCycle;
}

export function getGroupDefaultCycleAmount(group: Pick<SusuGroup, 'fixedDailyAmount'>, slots: MemberSlot[]): number {
  return slots.find((slot) => slot.status !== 'defaulted')?.amountPerCycle ?? group.fixedDailyAmount;
}

export function getSlotDailyAmount(group: SusuGroup, slot: Pick<MemberSlot, 'amountPerCycle'>, date: string): number {
  return getCycleDailyAmountMinor(group, slot.amountPerCycle, date) / 100;
}

export function generateSlotPayoutSchedule(
  groupId: string,
  group: import('../types/susu').SusuGroup,
  slots: MemberSlot[],
  members: GroupMember[]
): PayoutScheduleWeek[] {
  const activeSlots = slots.filter((slot) => slot.status !== 'defaulted');
  const totalCycles = Math.max(1, activeSlots.length, ...activeSlots.map((slot) => slot.payoutCycleNumber));
  const todayStr = formatDateStr(new Date());
  const schedule: PayoutScheduleWeek[] = [];

  for (let cycleNumber = 1; cycleNumber <= totalCycles; cycleNumber++) {
    const dueDate = getCycleDate(group, cycleNumber, 'payout');
    const previousPayoutDate = cycleNumber > 1 ? getCycleDate(group, cycleNumber - 1, 'payout') : null;
    const firstContributionDate = getFirstCycleDate(group);
    let contributionDate = previousPayoutDate
      ? addDays(previousPayoutDate, 1)
      : firstContributionDate;
    let expectedPoolMinor = 0;
    while (contributionDate <= dueDate) {
      expectedPoolMinor += activeSlots.reduce(
        (total, slot) => total + getCycleDailyAmountMinor(group, slot.amountPerCycle, contributionDate),
        0
      );
      contributionDate = addDays(contributionDate, 1);
    }
    const expectedPoolAmount = expectedPoolMinor / 100;
    const cycleSlots = activeSlots.filter((slot) => slot.payoutCycleNumber === cycleNumber);
    const statusForCycle = (): PayoutWeekStatus => {
      if (todayStr > dueDate) return 'overdue';
      if (todayStr === dueDate) return 'current';
      return 'upcoming';
    };

    if (cycleSlots.length === 0) {
      schedule.push({
        id: `schedule-cycle-${cycleNumber}`,
        groupId,
        memberId: '',
        memberName: 'Available Cycle',
        weekNumber: cycleNumber,
        payoutCycleNumber: cycleNumber,
        dueDate,
        weekStartDate: dueDate,
        weekEndDate: dueDate,
        status: statusForCycle(),
        expectedPoolAmount,
        isAvailable: true
      });
      continue;
    }

    for (const slot of cycleSlots) {
      const member = members.find((candidate) => candidate.id === slot.memberId);
      schedule.push({
        id: `schedule-slot-${slot.id}`,
        groupId,
        memberId: slot.memberId,
        memberName: member?.name || 'Unknown Member',
        slotId: slot.id,
        slotName: slot.slotName,
        amountPerCycle: slot.amountPerCycle,
        amountPerWeek: slot.amountPerCycle,
        payoutCycleNumber: cycleNumber,
        dueDate,
        weekNumber: cycleNumber,
        weekStartDate: dueDate,
        weekEndDate: dueDate,
        status: slot.status === 'paid_out' ? 'paid_out' : statusForCycle(),
        expectedPoolAmount,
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
