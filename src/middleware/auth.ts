import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { AppError } from '../errors';

declare global {
  namespace Express {
    interface Request {
      userId?: number;
      user?: { id: number };
    }
  }
}

export interface AuthRequest extends Request {
  userId?: number;
  user?: { id: number };
}

export const verifyToken = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  const authorization = req.header('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    next(new AppError('Token de autenticação não informado.', 401));
    return;
  }

  try {
    const secret = process.env.JWT_SECRET || config.jwtSecret;
    const payload = jwt.verify(authorization.slice(7), secret);
    if (typeof payload === 'string') {
      throw new Error('Payload inválido');
    }
    const id = typeof payload.userId === 'number' ? payload.userId : payload.id;
    if (typeof id !== 'number') {
      throw new Error('Payload inválido');
    }
    req.userId = id;
    req.user = { id };
    next();
  } catch {
    next(new AppError('Token de autenticação inválido ou expirado.', 401));
  }
};

export const requireAuth = verifyToken;
