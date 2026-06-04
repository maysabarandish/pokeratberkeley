import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../db';
import { signAccessToken, signRefreshToken, verifyToken, hashToken, JwtPayload } from './jwt';
import { authRequired, AuthRequest } from './middleware';

const router = Router();

router.post('/login', async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password required' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { berkeleyEmail: email.toLowerCase().trim() } });
  if (!user) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const payload: JwtPayload = { userId: user.id, accountType: user.accountType as JwtPayload['accountType'] };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt },
  });

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    accessToken,
    user: {
      id: user.id,
      displayName: user.displayName,
      accountType: user.accountType,
      staffTitle: user.staffTitle,
      chipBalance: user.chipBalance,
    },
  });
});

router.post('/refresh', async (req: Request, res: Response) => {
  const token = req.cookies?.refreshToken as string | undefined;
  if (!token) {
    res.status(401).json({ error: 'No refresh token' });
    return;
  }
  try {
    const payload = verifyToken(token);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!stored || stored.expiresAt < new Date()) {
      res.status(401).json({ error: 'Refresh token invalid or expired' });
      return;
    }
    const accessToken = signAccessToken({ userId: payload.userId, accountType: payload.accountType });
    res.json({ accessToken });
  } catch {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

router.post('/logout', authRequired, async (req: AuthRequest, res: Response) => {
  const token = req.cookies?.refreshToken as string | undefined;
  if (token) {
    await prisma.refreshToken.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  res.clearCookie('refreshToken');
  res.json({ ok: true });
});

router.get('/me', authRequired, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({
    id: user.id,
    displayName: user.displayName,
    firstName: user.firstName,
    lastName: user.lastName,
    berkeleyEmail: user.berkeleyEmail,
    accountType: user.accountType,
    staffTitle: user.staffTitle,
    chipBalance: user.chipBalance,
  });
});

export default router;
