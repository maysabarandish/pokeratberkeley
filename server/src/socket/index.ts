import { Server, Socket } from 'socket.io';
import { socketAuthMiddleware } from '../auth/middleware';
import { JwtPayload } from '../auth/jwt';
import { gameManager } from '../game/GameManager';
import { CLIENT_EVENTS, SERVER_EVENTS, ActionType, ShowdownResult } from '@poker/shared';
import { startInterval, stopInterval, stopAllIntervalsForSession } from '../attendance/tracker';
import { persistHand } from '../game/logger/handLogger';
import { GameTable } from '../game/GameTable';
import { checkChipConservation } from '../game/chipConservation';
import prisma from '../db';

function getUser(socket: Socket): JwtPayload {
  return (socket as any).user as JwtPayload;
}

function emitTableState(socket: Socket, table: GameTable, userId: string) {
  const user = getUser(socket);
  const state = table.buildClientState(userId, user.accountType === 'staff');
  socket.emit(SERVER_EVENTS.TABLE_STATE, state);
}

function broadcastTableState(io: Server, table: GameTable) {
  const room = `table:${table.config.tableId}`;
  io.in(room).fetchSockets().then(sockets => {
    for (const s of sockets) {
      const uid = (s as any).user?.userId as string | undefined;
      const accountType = (s as any).user?.accountType as string | undefined;
      if (uid) {
        const state = table.buildClientState(uid, accountType === 'staff');
        s.emit(SERVER_EVENTS.TABLE_STATE, state);
      }
    }
  });
}

export function setupSocket(io: Server) {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket: Socket) => {
    const user = getUser(socket);
    console.log(`Socket connected: ${user.userId}`);

    // ── Reconnect: check if this user is seated somewhere
    const existingTable = gameManager.getAllTables().find(t => t.getSeatByUser(user.userId));
    if (existingTable) {
      existingTable.reconnect(user.userId, socket.id);
      socket.join(`table:${existingTable.config.tableId}`);
      emitTableState(socket, existingTable, user.userId);
    }

    // ── Join table room ────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.JOIN_TABLE, async (tableId: string) => {
      const table = gameManager.getTable(tableId);
      if (!table) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'TABLE_NOT_FOUND', message: 'Table not found' });
        return;
      }
      socket.join(`table:${tableId}`);
      emitTableState(socket, table, user.userId);
    });

    // ── Sit down ──────────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.SIT_DOWN, async (tableId: string) => {
      if (user.accountType === 'staff') {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'FORBIDDEN', message: 'Staff cannot sit at a table' });
        return;
      }
      const table = gameManager.getTable(tableId);
      if (!table) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'TABLE_NOT_FOUND', message: 'Table not found' });
        return;
      }

      // Deduct buy-in from account balance
      const cost = table.config.buyinChips;
      const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
      if (!dbUser || dbUser.chipBalance < cost) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'INSUFFICIENT_BALANCE', message: 'Insufficient chip balance' });
        return;
      }

      await prisma.user.update({ where: { id: user.userId }, data: { chipBalance: { decrement: cost } } });

      const result = table.sitDown(user.userId, dbUser.displayName, socket.id);
      if (!result.success) {
        await prisma.user.update({ where: { id: user.userId }, data: { chipBalance: { increment: cost } } });
        socket.emit(SERVER_EVENTS.ERROR, { code: 'SIT_DOWN_FAILED', message: result.error });
        return;
      }

      // Persist seat so chips can be recovered on crash/restart
      await prisma.tableSeat.upsert({
        where: { tableId_userId: { tableId, userId: user.userId } },
        update: { stack: cost },
        create: { tableId, userId: user.userId, stack: cost },
      });

      socket.join(`table:${tableId}`);
      broadcastTableState(io, table);
      checkChipConservation('sit_down').catch(() => {});
    });

    // ── Stand up ──────────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.STAND_UP, async (tableId: string) => {
      const table = gameManager.getTable(tableId);
      if (!table) return;
      const seat = table.getSeatByUser(user.userId);
      if (!seat) return;

      const chips = seat.stack;
      table.standUp(user.userId);

      // Return chips to account balance
      if (chips > 0) {
        await prisma.user.update({ where: { id: user.userId }, data: { chipBalance: { increment: chips } } });
      }
      await prisma.tableSeat.deleteMany({ where: { tableId, userId: user.userId } });
      broadcastTableState(io, table);
      checkChipConservation('stand_up').catch(() => {});
    });

    // ── Sit out ───────────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.SIT_OUT, (tableId: string) => {
      const table = gameManager.getTable(tableId);
      if (!table) return;
      table.sitOut(user.userId);
      broadcastTableState(io, table);
    });

    // ── Return from sit out ───────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.RETURN_FROM_SIT_OUT, (tableId: string) => {
      const table = gameManager.getTable(tableId);
      if (!table) return;
      table.returnFromSitOut(user.userId);
      broadcastTableState(io, table);
    });

    // ── Player action ─────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.PLAYER_ACTION, ({ tableId, action, amount }: { tableId: string; action: ActionType; amount?: number }) => {
      const table = gameManager.getTable(tableId);
      if (!table) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'TABLE_NOT_FOUND', message: 'Table not found' });
        return;
      }
      const result = table.handleAction(user.userId, action, amount);
      if (!result.success) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'ACTION_FAILED', message: result.error });
        return;
      }
      broadcastTableState(io, table);
    });

    // ── Reload chips ──────────────────────────────────────────────────────
    socket.on(CLIENT_EVENTS.REQUEST_RELOAD, async (tableId: string) => {
      const table = gameManager.getTable(tableId);
      if (!table) return;
      const result = table.reload(user.userId);
      if (!result.success) {
        socket.emit(SERVER_EVENTS.ERROR, { code: 'RELOAD_FAILED', message: result.error });
        return;
      }
      // Deduct cost from account balance
      await prisma.user.update({
        where: { id: user.userId },
        data: { chipBalance: { decrement: result.cost! } },
      });
      broadcastTableState(io, table);
    });

    // ── Disconnect ────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      for (const table of gameManager.getAllTables()) {
        if (table.getSeatByUser(user.userId)) {
          table.disconnect(user.userId);
          broadcastTableState(io, table);
        }
      }
    });
  });

  // ── Wire GameTable events to attendance tracker and hand logger ───────────
  function wireTableEvents(table: GameTable, io: Server) {
    const { tableId, sessionId } = table.config;

    table.on('attendance_start', async (userId: string) => {
      const session = await prisma.playingSession.findUnique({ where: { id: sessionId } });
      if (!session) return;
      await startInterval(userId, sessionId, tableId, session.windowStart, session.windowEnd);
      io.to(`table:${tableId}`).emit(SERVER_EVENTS.ATTENDANCE_UPDATE, { userId });
    });

    table.on('attendance_stop', async (userId: string) => {
      await stopInterval(userId, tableId);
      io.to(`table:${tableId}`).emit(SERVER_EVENTS.ATTENDANCE_UPDATE, { userId });
    });

    table.on('reload', async (userId: string, cost: number) => {
      // Already handled in socket handler; this is for logging if needed
    });

    table.on('hand_ended', async (handNumber: number, results: ShowdownResult[], seedHash: string) => {
      try {
        const session = await prisma.playingSession.findUnique({ where: { id: sessionId } });
        const weekNumber = session?.weekNumber || 0;
        await persistHand(
          tableId,
          handNumber,
          weekNumber,
          table.buildClientState().communityCards,
          table.buildClientState().totalPot,
          table.config.sessionWindowStart ? new Date() : new Date(),
          new Date(),
          seedHash,
          table.seats,
          results
        );

        // Update seat stack snapshots so a crash recovery returns accurate chips
        for (const seat of table.seats.filter(s => s.userId)) {
          await prisma.tableSeat.updateMany({
            where: { tableId, userId: seat.userId! },
            data: { stack: seat.stack },
          });
        }
      } catch (err) {
        console.error('Failed to persist hand:', err);
      }
      checkChipConservation('hand_ended').catch(() => {});
    });

    table.on('state_changed', () => {
      broadcastTableState(io, table);
    });

    table.on('session_ended', async () => {
      // Return each seated player's stack to their chip balance
      for (const seat of table.seats.filter(s => s.userId)) {
        if (seat.stack > 0) {
          await prisma.user.update({
            where: { id: seat.userId! },
            data: { chipBalance: { increment: seat.stack } },
          });
        }
      }
      // Close all open attendance intervals for this session
      await stopAllIntervalsForSession(sessionId);
      // Remove persisted seat records
      await prisma.tableSeat.deleteMany({ where: { tableId } });
      // Close table in DB and evict from memory
      await prisma.table.update({ where: { id: tableId }, data: { status: 'closed', closedAt: new Date() } });
      gameManager.removeTable(tableId);
      checkChipConservation('session_ended').catch(() => {});
    });
  }

  return { wireTableEvents };
}
