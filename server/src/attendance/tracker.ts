import prisma from '../db';

interface ActiveInterval {
  intervalId: string;
  userId: string;
  sessionId: string;
  tableId: string;
  seatedAt: Date;
  sessionWindowStart: Date;
  sessionWindowEnd: Date;
  overtimeFinalHandActive: boolean; // if true, don't stop on window end
}

// In-memory tracking of open intervals
const activeIntervals = new Map<string, ActiveInterval>(); // key: `${userId}:${tableId}`

export async function startInterval(
  userId: string,
  sessionId: string,
  tableId: string,
  sessionWindowStart: Date,
  sessionWindowEnd: Date
): Promise<void> {
  const key = `${userId}:${tableId}`;
  if (activeIntervals.has(key)) return; // already tracking

  const interval = await prisma.attendanceInterval.create({
    data: {
      userId,
      sessionId,
      tableId,
      seatedAt: new Date(),
      status: 'active',
    },
  });

  activeIntervals.set(key, {
    intervalId: interval.id,
    userId,
    sessionId,
    tableId,
    seatedAt: interval.seatedAt,
    sessionWindowStart,
    sessionWindowEnd,
    overtimeFinalHandActive: false,
  });
}

export async function stopInterval(userId: string, tableId: string): Promise<void> {
  const key = `${userId}:${tableId}`;
  const active = activeIntervals.get(key);
  if (!active) return;

  activeIntervals.delete(key);
  await closeInterval(active);
}

export function markOvertimeFinalHand(userId: string, tableId: string): void {
  const key = `${userId}:${tableId}`;
  const active = activeIntervals.get(key);
  if (active) active.overtimeFinalHandActive = true;
}

export function clearOvertimeFinalHand(userId: string, tableId: string): void {
  const key = `${userId}:${tableId}`;
  const active = activeIntervals.get(key);
  if (active) active.overtimeFinalHandActive = false;
}

async function closeInterval(active: ActiveInterval): Promise<void> {
  const now = new Date();
  const effectiveEnd = active.overtimeFinalHandActive
    ? now
    : new Date(Math.min(now.getTime(), active.sessionWindowEnd.getTime()));

  const startEligible = new Date(
    Math.max(active.seatedAt.getTime(), active.sessionWindowStart.getTime())
  );

  const eligibleMs = Math.max(0, effectiveEnd.getTime() - startEligible.getTime());
  const eligibleMinutes = Math.floor(eligibleMs / 60000);

  await prisma.attendanceInterval.update({
    where: { id: active.intervalId },
    data: {
      leftAt: now,
      eligibleMinutes,
      status: 'closed',
    },
  });

  await recomputeWeeklyProgress(active.userId);
}

export async function stopAllIntervalsForSession(sessionId: string): Promise<void> {
  const toStop = Array.from(activeIntervals.values()).filter(a => a.sessionId === sessionId);
  for (const a of toStop) {
    activeIntervals.delete(`${a.userId}:${a.tableId}`);
    await closeInterval(a);
  }
}

// Recompute weekly progress for a user after an interval closes
export async function recomputeWeeklyProgress(userId: string): Promise<void> {
  // Group all closed intervals for this user by week
  const intervals = await prisma.attendanceInterval.findMany({
    where: { userId, status: 'closed' },
    include: { session: true },
  });

  // Group by week number
  const weekMap = new Map<number, { sessionId: string; tableId: string; seatedAt: Date; leftAt: Date; eligibleMinutes: number }[]>();
  for (const interval of intervals) {
    const week = interval.session.weekNumber;
    if (!weekMap.has(week)) weekMap.set(week, []);
    weekMap.get(week)!.push({
      sessionId: interval.sessionId,
      tableId: interval.tableId,
      seatedAt: interval.seatedAt,
      leftAt: interval.leftAt!,
      eligibleMinutes: interval.eligibleMinutes,
    });
  }

  for (const [weekNumber, weekIntervals] of weekMap) {
    const requirement = await prisma.weeklyRequirement.findUnique({ where: { weekNumber } });
    if (!requirement) continue;

    // Deduplicate overlapping intervals (multi-table)
    const totalEligibleMinutes = deduplicateIntervals(weekIntervals);
    const handsPlayed = 0; // updated separately via hand logging

    const status = computeStatus(totalEligibleMinutes, requirement.requiredMinutes);

    await prisma.weeklyStudentProgress.upsert({
      where: { userId_weekNumber: { userId, weekNumber } },
      update: { eligibleMinutes: totalEligibleMinutes, status },
      create: {
        userId,
        weekNumber,
        requirementId: requirement.id,
        eligibleMinutes: totalEligibleMinutes,
        status,
      },
    });
  }
}

export function deduplicateIntervals(
  intervals: { seatedAt: Date; leftAt: Date }[]
): number {
  if (intervals.length === 0) return 0;

  // Sort by start time
  const sorted = intervals
    .map(i => ({ start: i.seatedAt.getTime(), end: i.leftAt.getTime() }))
    .sort((a, b) => a.start - b.start);

  let totalMs = 0;
  let currentStart = sorted[0].start;
  let currentEnd = sorted[0].end;

  for (let i = 1; i < sorted.length; i++) {
    const { start, end } = sorted[i];
    if (start <= currentEnd) {
      // Overlapping — merge
      currentEnd = Math.max(currentEnd, end);
    } else {
      totalMs += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    }
  }
  totalMs += currentEnd - currentStart;
  return Math.floor(totalMs / 60000);
}

function computeStatus(eligibleMinutes: number, requiredMinutes: number): string {
  return eligibleMinutes >= requiredMinutes ? 'complete' : 'incomplete';
}
