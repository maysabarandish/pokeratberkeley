import { Router, Response } from 'express';
import prisma from '../db';
import { authRequired, staffOnly, AuthRequest } from '../auth/middleware';
import { getChipSummary, expandClubBalance } from '../game/chipConservation';
import { deduplicateIntervals } from '../attendance/tracker';

const router = Router();

// Full student list with current-week progress
router.get('/students', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const students = await prisma.user.findMany({
    where: { accountType: 'enrolled_student' },
    orderBy: { lastName: 'asc' },
    select: {
      id: true,
      displayName: true,
      firstName: true,
      lastName: true,
      berkeleyEmail: true,
      chipBalance: true,
      refillCount: true,
      weeklyProgress: {
        orderBy: { weekNumber: 'desc' },
        take: 1,
        include: { requirement: true },
      },
    },
  });

  // Also get the current week's requirement
  const currentWeek = await getCurrentWeekNumber();
  const req_ = await prisma.weeklyRequirement.findUnique({ where: { weekNumber: currentWeek } });

  res.json({ students, currentWeek, requirement: req_ });
});

// Per-student detail
router.get('/students/:id', authRequired, staffOnly, async (req: AuthRequest, res: Response) => {
  const student = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: {
      weeklyProgress: {
        include: { requirement: true },
        orderBy: { weekNumber: 'asc' },
      },
      attendanceIntervals: {
        include: { session: true },
        orderBy: { seatedAt: 'desc' },
      },
      adminOverridesReceived: {
        include: { staffUser: { select: { displayName: true } } },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  if (!student) { res.status(404).json({ error: 'Student not found' }); return; }
  res.json(student);
});

// Manual override
router.post('/override', authRequired, staffOnly, async (req: AuthRequest, res: Response) => {
  const { userId, overrideType, newValue, reason, weekNumber } = req.body as {
    userId: string;
    overrideType: 'attendance_minutes' | 'week_status' | 'balance';
    newValue: string;
    reason: string;
    weekNumber?: number;
  };

  if (!userId || !overrideType || !newValue || !reason?.trim()) {
    res.status(400).json({ error: 'userId, overrideType, newValue, and reason are required' });
    return;
  }

  let oldValue = '';

  if (overrideType === 'attendance_minutes' && weekNumber != null) {
    const progress = await prisma.weeklyStudentProgress.findUnique({
      where: { userId_weekNumber: { userId, weekNumber } },
    });
    oldValue = String(progress?.eligibleMinutes || 0);
    await prisma.weeklyStudentProgress.upsert({
      where: { userId_weekNumber: { userId, weekNumber } },
      update: {
        eligibleMinutes: parseInt(newValue),
        manuallyOverridden: true,
        overrideReason: reason,
        status: await getComputedStatus(parseInt(newValue), weekNumber),
      },
      create: {
        userId,
        weekNumber,
        requirementId: (await prisma.weeklyRequirement.findUnique({ where: { weekNumber } }))?.id || '',
        eligibleMinutes: parseInt(newValue),
        manuallyOverridden: true,
        overrideReason: reason,
        status: 'overridden',
      },
    });
  } else if (overrideType === 'week_status' && weekNumber != null) {
    const progress = await prisma.weeklyStudentProgress.findUnique({
      where: { userId_weekNumber: { userId, weekNumber } },
    });
    oldValue = progress?.status || 'incomplete';
    await prisma.weeklyStudentProgress.upsert({
      where: { userId_weekNumber: { userId, weekNumber } },
      update: {
        status: newValue,
        manuallyOverridden: true,
        overrideReason: reason,
      },
      create: {
        userId,
        weekNumber,
        requirementId: (await prisma.weeklyRequirement.findUnique({ where: { weekNumber } }))?.id || '',
        status: newValue,
        manuallyOverridden: true,
        overrideReason: reason,
      },
    });
  } else if (overrideType === 'balance') {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    oldValue = String(user?.chipBalance || 0);
    await prisma.user.update({ where: { id: userId }, data: { chipBalance: parseInt(newValue) } });
  }

  await prisma.adminOverride.create({
    data: {
      userId,
      staffUserId: req.user!.userId,
      overrideType,
      oldValue,
      newValue,
      reason,
    },
  });

  res.json({ ok: true });
});

// CSV export
router.get('/export.csv', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const students = await prisma.user.findMany({
    where: { accountType: 'enrolled_student' },
    orderBy: { lastName: 'asc' },
    include: {
      weeklyProgress: {
        include: { requirement: true },
        orderBy: { weekNumber: 'asc' },
      },
    },
  });

  const requirements = await prisma.weeklyRequirement.findMany({ orderBy: { weekNumber: 'asc' } });
  const weeks = requirements.map(r => r.weekNumber);

  const header = ['Last Name', 'First Name', 'Email', ...weeks.map(w => `Week ${w} Minutes`), ...weeks.map(w => `Week ${w} Status`)];
  const rows: string[][] = [header];

  for (const student of students) {
    const progressByWeek = new Map(student.weeklyProgress.map(p => [p.weekNumber, p]));
    const minutesCols = weeks.map(w => String(progressByWeek.get(w)?.eligibleMinutes || 0));
    const statusCols = weeks.map(w => progressByWeek.get(w)?.status || 'incomplete');
    rows.push([student.lastName, student.firstName, student.berkeleyEmail, ...minutesCols, ...statusCols]);
  }

  const csv = rows.map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="attendance.csv"');
  res.send(csv);
});

// Pending chip requests
router.get('/chip-requests', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const requests = await prisma.chipRequest.findMany({
    where: { status: 'pending' },
    include: {
      user: { select: { displayName: true, berkeleyEmail: true, chipBalance: true, refillCount: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  res.json(requests);
});

const CHIP_TOP_UP = 10000;

router.post('/chip-requests/:id/approve', authRequired, staffOnly, async (req: AuthRequest, res: Response) => {
  const request = await prisma.chipRequest.findUnique({
    where: { id: req.params.id },
    include: { user: { select: { displayName: true, refillCount: true } } },
  });
  if (!request || request.status !== 'pending') {
    res.status(404).json({ error: 'Request not found or already processed' });
    return;
  }

  await prisma.$transaction([
    prisma.chipRequest.update({
      where: { id: request.id },
      data: { status: 'approved', approvedAt: new Date(), approvedBy: req.user!.userId },
    }),
    prisma.user.update({
      where: { id: request.userId },
      data: { chipBalance: { increment: CHIP_TOP_UP }, refillCount: { increment: 1 } },
    }),
  ]);

  const newRefillCount = request.user.refillCount + 1;
  expandClubBalance(CHIP_TOP_UP);
  console.log(
    `[chips] Staff ${req.user!.userId} approved top-up for ${request.user.displayName} ` +
    `(${request.userId}): +${CHIP_TOP_UP} chips, refill #${newRefillCount}`
  );

  res.json({ ok: true });
});

// Chip conservation summary
router.get('/chip-summary', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const summary = await getChipSummary();
  res.json(summary);
});

// Full attendance matrix for staff — weekly roster + gradebook
router.get('/attendance', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const currentWeek = await getCurrentWeekNumber();

  const [requirements, students] = await Promise.all([
    prisma.weeklyRequirement.findMany({ orderBy: { weekNumber: 'asc' } }),
    prisma.user.findMany({
      where: { accountType: 'enrolled_student' },
      orderBy: { lastName: 'asc' },
      select: {
        id: true,
        displayName: true,
        firstName: true,
        lastName: true,
        weeklyProgress: { select: { weekNumber: true, eligibleMinutes: true, manuallyOverridden: true } },
      },
    }),
  ]);

  const studentsData = students.map(student => {
    const pMap = new Map(student.weeklyProgress.map(p => [p.weekNumber, p]));

    const progress = requirements.map(req => {
      const p = pMap.get(req.weekNumber);
      const eligibleMinutes = p?.eligibleMinutes ?? 0;
      return {
        weekNumber: req.weekNumber,
        eligibleMinutes,
        // all-or-nothing: meets threshold or not, ignoring stored status which can be stale
        status: eligibleMinutes >= req.requiredMinutes ? 'complete' : 'incomplete',
        manuallyOverridden: p?.manuallyOverridden ?? false,
      };
    });

    // Grade denominator = past weeks only (weekNumber strictly less than currentWeek)
    const past = progress.filter(p => p.weekNumber < currentWeek);
    const denominator = past.length;
    const numerator = past.filter(p => p.status === 'complete').length;

    return {
      id: student.id,
      displayName: student.displayName,
      firstName: student.firstName,
      lastName: student.lastName,
      progress,
      grade: {
        numerator,
        denominator,
        pct: denominator > 0 ? Math.round((numerator / denominator) * 100) : null,
      },
    };
  });

  res.json({ currentWeek, requirements, students: studentsData });
});

// Attendance data for student dashboard
router.get('/attendance/me/sessions', authRequired, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const now = new Date();

  const [sessions, intervals, requirements] = await Promise.all([
    prisma.playingSession.findMany({ where: { windowEnd: { lt: now } }, orderBy: { date: 'asc' } }),
    prisma.attendanceInterval.findMany({ where: { userId, status: 'closed' } }),
    prisma.weeklyRequirement.findMany(),
  ]);

  const reqMap = new Map(requirements.map(r => [r.weekNumber, r.requiredMinutes]));
  const intervalsBySession = new Map<string, { seatedAt: Date; leftAt: Date }[]>();
  for (const iv of intervals) {
    if (!iv.leftAt) continue;
    if (!intervalsBySession.has(iv.sessionId)) intervalsBySession.set(iv.sessionId, []);
    intervalsBySession.get(iv.sessionId)!.push({ seatedAt: iv.seatedAt, leftAt: iv.leftAt });
  }

  const result = sessions.map(s => {
    const eligibleMinutes = deduplicateIntervals(intervalsBySession.get(s.id) || []);
    const requiredMinutes = reqMap.get(s.weekNumber) ?? 120;
    return {
      sessionId: s.id,
      weekNumber: s.weekNumber,
      label: s.label,
      date: s.date,
      windowStart: s.windowStart,
      windowEnd: s.windowEnd,
      eligibleMinutes,
      requiredMinutes,
      metRequirement: eligibleMinutes >= requiredMinutes,
    };
  });

  res.json(result);
});

router.get('/attendance/me/weekly', authRequired, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const progress = await prisma.weeklyStudentProgress.findMany({
    where: { userId },
    include: { requirement: true },
    orderBy: { weekNumber: 'asc' },
  });

  // Fill in weeks with no progress entries (show as incomplete)
  const requirements = await prisma.weeklyRequirement.findMany({ orderBy: { weekNumber: 'asc' } });
  const progressMap = new Map(progress.map(p => [p.weekNumber, p]));

  const result = requirements.map(r => {
    const p = progressMap.get(r.weekNumber);
    return {
      weekNumber: r.weekNumber,
      requiredMinutes: r.requiredMinutes,
      isRequired: r.isRequired,
      eligibleMinutes: p?.eligibleMinutes || 0,
      handsPlayed: p?.handsPlayed || 0,
      status: p?.status || 'incomplete',
      manuallyOverridden: p?.manuallyOverridden || false,
      overrideReason: p?.overrideReason || null,
    };
  });

  res.json(result);
});

async function getCurrentWeekNumber(): Promise<number> {
  const now = new Date();
  // Find the most recent active session to determine week
  const recentSession = await prisma.playingSession.findFirst({
    orderBy: { date: 'desc' },
  });
  return recentSession?.weekNumber || 1;
}

async function getComputedStatus(eligibleMinutes: number, weekNumber: number): Promise<string> {
  const req = await prisma.weeklyRequirement.findUnique({ where: { weekNumber } });
  if (!req) return 'incomplete';
  return eligibleMinutes >= req.requiredMinutes ? 'complete' : 'incomplete';
}

export default router;
