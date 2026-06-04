import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { Server as SocketServer } from 'socket.io';
import { config } from './config';
import authRouter from './auth/router';
import rosterRouter from './roster/router';
import accountsRouter from './accounts/router';
import sessionsRouter, { setSocketDeps } from './sessions/router';
import staffRouter from './staff/router';
import { setupSocket } from './socket/index';
import prisma from './db';
import { gameManager } from './game/GameManager';
import { stopAllIntervalsForSession } from './attendance/tracker';
import { checkChipConservation } from './game/chipConservation';
import { ACTION_TIMER_SECONDS, BIG_BLIND, BUYIN_CHIPS, SMALL_BLIND } from '@poker/shared';

const app = express();
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: { origin: config.clientOrigin, credentials: true },
});

app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', authRouter);
app.use('/api/staff', rosterRouter);
app.use('/api/accounts', accountsRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/staff', staffRouter);
app.use('/api', staffRouter); // attendance/me/weekly accessible to students

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Set up Socket.io
const { wireTableEvents } = setupSocket(io);
setSocketDeps(wireTableEvents, io);

// Return chips from TableSeat records for a table being closed on restart.
// This is the crash-recovery path: in-memory state is gone, but TableSeat records
// hold the stack values at the end of the last completed hand.
async function recoverSeatedChips(tableId: string): Promise<void> {
  const seats = await prisma.tableSeat.findMany({ where: { tableId } });
  for (const seat of seats) {
    if (seat.stack > 0) {
      await prisma.user.update({
        where: { id: seat.userId },
        data: { chipBalance: { increment: seat.stack } },
      });
      console.log(`[chips] Recovered ${seat.stack} chips for user ${seat.userId} from table ${tableId}`);
    }
  }
  await prisma.tableSeat.deleteMany({ where: { tableId } });
}

// Restore active sessions from DB on startup
async function restoreActiveSessions() {
  const now = new Date();
  const activeSessions = await prisma.playingSession.findMany({
    where: { status: 'active' },
    include: { tables: { where: { status: { not: 'closed' } } } },
  });

  for (const session of activeSessions) {
    if (session.windowEnd < now) {
      // Window already passed — return any seated chips and close tables
      for (const table of session.tables) {
        await recoverSeatedChips(table.id);
        await stopAllIntervalsForSession(session.id);
        await prisma.table.update({ where: { id: table.id }, data: { status: 'closed', closedAt: now } });
        console.log(`Closed stale table ${table.label} for expired session ${session.label}`);
      }
      continue;
    }

    for (const table of session.tables) {
      // Return any chips from a previous crash before recreating the empty table
      await recoverSeatedChips(table.id);

      const existing = gameManager.getTable(table.id);
      if (!existing) {
        const gameTable = gameManager.createTable({
          tableId: table.id,
          sessionId: session.id,
          tableLabel: table.label,
          maxSeats: table.maxSeats,
          smallBlind: table.smallBlind,
          bigBlind: table.bigBlind,
          buyinChips: table.buyinChips,
          actionTimerSeconds: ACTION_TIMER_SECONDS,
          sessionWindowStart: session.windowStart.getTime(),
          sessionWindowEnd: session.windowEnd.getTime(),
          weekNumber: session.weekNumber,
        });
        wireTableEvents(gameTable, io);
        console.log(`Restored table ${table.label} for session ${session.label}`);
      }
    }
  }
}

// Cash out all seated players gracefully (used on SIGTERM and similar shutdown signals)
async function cashOutAllTables(): Promise<void> {
  for (const table of gameManager.getAllTables()) {
    const { tableId, sessionId } = table.config;
    for (const seat of table.seats.filter(s => s.userId)) {
      if (seat.stack > 0) {
        await prisma.user.update({
          where: { id: seat.userId! },
          data: { chipBalance: { increment: seat.stack } },
        });
        console.log(`[chips] Graceful shutdown: returned ${seat.stack} chips to user ${seat.userId}`);
      }
    }
    await stopAllIntervalsForSession(sessionId);
    await prisma.tableSeat.deleteMany({ where: { tableId } });
    await prisma.table.update({ where: { id: tableId }, data: { status: 'closed', closedAt: new Date() } });
  }
}

server.listen(config.port, async () => {
  console.log(`Server running on port ${config.port}`);
  await restoreActiveSessions();
  // Initialize the conservation baseline after all crash-recovery chip returns are done
  await checkChipConservation('startup');
});

process.on('SIGTERM', async () => {
  console.log('SIGTERM received — cashing out all seated players before shutdown...');
  await cashOutAllTables();
  await prisma.$disconnect();
  server.close();
});
