import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../db';
import { authRequired, AuthRequest } from '../auth/middleware';

const router = Router();

router.post('/claim', async (req: Request, res: Response) => {
  const { email, sid, password } = req.body as { email: string; sid: string; password: string };
  if (!email || !sid || !password) {
    res.status(400).json({ error: 'Email, SID, and password are required' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }

  const normalEmail = email.toLowerCase().trim();
  const entry = await prisma.rosterEntry.findFirst({
    where: { berkeleyEmail: normalEmail, sid: sid.trim() },
  });

  if (!entry) {
    await prisma.accountClaim.create({
      data: { emailUsed: normalEmail, sidUsed: sid.trim(), status: 'failed' },
    });
    res.status(404).json({
      error:
        "Looks like we don't have you on the student roster for this semester. Please double-check your Berkeley email and Student ID.",
    });
    return;
  }

  if (entry.claimedUserId) {
    await prisma.accountClaim.create({
      data: {
        emailUsed: normalEmail,
        sidUsed: sid.trim(),
        matchedRosterEntryId: entry.id,
        status: 'already_claimed',
      },
    });
    res.status(409).json({ error: 'This account has already been claimed. Please log in.' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      berkeleyEmail: normalEmail,
      sid: sid.trim(),
      firstName: entry.firstName,
      lastName: entry.lastName,
      displayName: `${entry.firstName} ${entry.lastName}`,
      passwordHash,
      accountType: 'enrolled_student',
      chipBalance: 10000,
    },
  });

  await prisma.rosterEntry.update({
    where: { id: entry.id },
    data: { claimedUserId: user.id, claimedAt: new Date() },
  });

  await prisma.accountClaim.create({
    data: {
      emailUsed: normalEmail,
      sidUsed: sid.trim(),
      matchedRosterEntryId: entry.id,
      status: 'success',
    },
  });

  res.json({ ok: true, message: 'Account created. You can now log in.' });
});

router.post('/chip-request', authRequired, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.accountType !== 'enrolled_student') {
    res.status(403).json({ error: 'Only students can request chips' });
    return;
  }
  if (user.chipBalance >= 200) {
    res.status(400).json({ error: 'You cannot request chips while your balance is 200 or above' });
    return;
  }
  const existing = await prisma.chipRequest.findFirst({ where: { userId, status: 'pending' } });
  if (existing) {
    res.status(409).json({ error: 'You already have a pending chip request' });
    return;
  }
  await prisma.chipRequest.create({ data: { userId } });
  res.json({ ok: true });
});

router.get('/me', authRequired, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) { res.status(404).json({ error: 'Not found' }); return; }
  res.json({
    id: user.id,
    displayName: user.displayName,
    firstName: user.firstName,
    accountType: user.accountType,
    chipBalance: user.chipBalance,
  });
});

export default router;
