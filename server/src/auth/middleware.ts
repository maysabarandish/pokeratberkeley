import { Request, Response, NextFunction } from 'express';
import { Socket } from 'socket.io';
import { verifyToken, JwtPayload } from './jwt';

export interface AuthRequest extends Request {
  user?: JwtPayload;
}

export function authRequired(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    req.user = verifyToken(header.slice(7));
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function staffOnly(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.accountType !== 'staff') {
    res.status(403).json({ error: 'Staff access required' });
    return;
  }
  next();
}

export function socketAuthMiddleware(socket: Socket, next: (err?: Error) => void) {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token) {
    next(new Error('Authentication required'));
    return;
  }
  try {
    const payload = verifyToken(token);
    (socket as any).user = payload;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
}
