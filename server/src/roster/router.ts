import { Router, Response } from 'express';
import multer from 'multer';
import prisma from '../db';
import { authRequired, staffOnly, AuthRequest } from '../auth/middleware';
import { parseRosterCsv } from './csvParser';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.post(
  '/roster/upload',
  authRequired,
  staffOnly,
  upload.single('roster'),
  async (req: AuthRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    try {
      const rows = parseRosterCsv(req.file.buffer);
      let created = 0;
      let skipped = 0;

      for (const row of rows) {
        const existing = await prisma.rosterEntry.findUnique({ where: { berkeleyEmail: row.berkeleyEmail } });
        if (existing) { skipped++; continue; }
        await prisma.rosterEntry.create({ data: row });
        created++;
      }

      res.json({ ok: true, created, skipped, total: rows.length });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

router.get('/roster', authRequired, staffOnly, async (_req: AuthRequest, res: Response) => {
  const entries = await prisma.rosterEntry.findMany({ orderBy: { lastName: 'asc' } });
  res.json(entries);
});

export default router;
