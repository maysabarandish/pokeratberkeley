import { Router, Response } from 'express';
import prisma from '../db';
import { authRequired, staffOnly, AuthRequest } from '../auth/middleware';
import { gameManager } from '../game/GameManager';
import { ACTION_TIMER_SECONDS, BIG_BLIND, BUYIN_CHIPS, SMALL_BLIND } from '@poker/shared';

let wireTableEvents: ((table: any, io: any) => void) | null = null;
let ioInstance: any = null;

export function setSocketDeps(wire: (table: any, io: any) => void, io: any) {
  wireTableEvents = wire;
  ioInstance = io;
}

const router = Router();

// Create session + table (staff only)
router.post('/', authRequired, staffOnly, async (req: AuthRequest, res: Response) => {
  const { label, date, windowStart, windowEnd, weekNumber } = req.body as {
    label: string;
    date: string;
    windowStart: string;
    windowEnd: string;
    weekNumber: number;
  };

  if (!label || !date || !windowStart || !windowEnd || weekNumber == null) {
    res.status(400).json({ error: 'label, date, windowStart, windowEnd, weekNumber are required' });
    return;
  }

  const session = await prisma.playingSession.create({
    data: {
      label,
      date: new Date(date),
      windowStart: new Date(windowStart),
      windowEnd: new Date(windowEnd),
      weekNumber: Number(weekNumber),
      status: 'active',
      createdByStaffId: req.user!.userId,
    },
  });

  // Create the first table
  const tableLabel = 'Table 1';
  const dbTable = await prisma.table.create({
    data: {
      sessionId: session.id,
      label: tableLabel,
      maxSeats: 6,
      smallBlind: SMALL_BLIND,
      bigBlind: BIG_BLIND,
      buyinChips: BUYIN_CHIPS,
      status: 'waiting',
    },
  });

  // Spin up in-memory game table
  const gameTable = gameManager.createTable({
    tableId: dbTable.id,
    sessionId: session.id,
    tableLabel,
    maxSeats: 6,
    smallBlind: SMALL_BLIND,
    bigBlind: BIG_BLIND,
    buyinChips: BUYIN_CHIPS,
    actionTimerSeconds: ACTION_TIMER_SECONDS,
    sessionWindowStart: new Date(windowStart).getTime(),
    sessionWindowEnd: new Date(windowEnd).getTime(),
    weekNumber: Number(weekNumber),
  });

  if (wireTableEvents && ioInstance) {
    wireTableEvents(gameTable, ioInstance);
  }

  res.json({ session, table: dbTable });
});

router.get('/', authRequired, async (req: AuthRequest, res: Response) => {
  const now = new Date();
  const sessions = await prisma.playingSession.findMany({
    include: { tables: true },
    orderBy: { createdAt: 'desc' },
  });
  // A table cannot be live after its session window has ended
  const result = sessions.map(s => ({
    ...s,
    tables: s.tables.map(t => ({
      ...t,
      status: s.windowEnd < now && t.status !== 'closed' ? 'closed' : t.status,
    })),
  }));
  res.json(result);
});

router.get('/:id', authRequired, async (req: AuthRequest, res: Response) => {
  const session = await prisma.playingSession.findUnique({
    where: { id: req.params.id },
    include: { tables: true },
  });
  if (!session) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(session);
});

export default router;
