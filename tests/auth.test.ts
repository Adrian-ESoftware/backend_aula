import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { AppDataSource } from '../src/data-source';
import { Users } from '../src/entity/Users';
import { AuthService } from '../src/services/AuthService';

describe('Autenticação com JWT (Users.comparePassword, AuthService e AuthController)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Users.comparePassword compara corretamente senha em texto plano com hash bcrypt', async () => {
    const user = new Users();
    user.password = await bcrypt.hash('123456', 10);

    expect(await user.comparePassword('123456')).toBe(true);
    expect(await user.comparePassword('errada')).toBe(false);
  });

  it('AuthService.login lança erro genérico para e-mail inexistente ou senha incorreta', async () => {
    const user = new Users();
    user.id = 1;
    user.name = 'Admin';
    user.email = 'admin@example.com';
    user.password = await bcrypt.hash('123456', 10);

    const mockRepo = {
      findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const authService = new AuthService();

    await expect(authService.login('naoexiste@example.com', '123456')).rejects.toThrow(
      'Usuário ou senha inválidos.',
    );
    await expect(authService.login('admin@example.com', 'senhaErrada')).rejects.toThrow(
      'Usuário ou senha inválidos.',
    );
  });

  it('AuthService.login retorna dados do usuário e token JWT válido para credenciais corretas', async () => {
    process.env.JWT_SECRET = 'test-secret-key';
    const user = new Users();
    user.id = 1;
    user.name = 'Admin';
    user.email = 'admin@example.com';
    user.password = await bcrypt.hash('123456', 10);

    const mockRepo = {
      findOne: vi.fn().mockResolvedValue(user),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const authService = new AuthService();
    const result = await authService.login('admin@example.com', '123456');

    expect(result.id).toBe(1);
    expect(result.name).toBe('Admin');
    expect(result.email).toBe('admin@example.com');
    expect(typeof result.token).toBe('string');

    const decoded = jwt.verify(result.token, 'test-secret-key') as { id: number; userId: number };
    expect(decoded.id).toBe(1);
    expect(decoded.userId).toBe(1);
  });

  it('POST /auth/login retorna 400 para campos vazios, 401 para falha e 200 com token no sucesso', async () => {
    const emptyRes = await request(app).post('/auth/login').send({ email: '', password: '' });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.message).toBe('E-mail e senha são obrigatórios.');

    const user = new Users();
    user.id = 1;
    user.name = 'Admin';
    user.email = 'admin@example.com';
    user.password = await bcrypt.hash('123456', 10);

    const mockRepo = {
      findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user).mockResolvedValueOnce(user),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const notFoundRes = await request(app)
      .post('/auth/login')
      .send({ email: 'naoexiste@example.com', password: '123456' });
    expect(notFoundRes.status).toBe(401);
    expect(notFoundRes.body.message).toBe('Usuário ou senha inválidos.');

    const wrongPassRes = await request(app)
      .post('/auth/login')
      .send({ email: 'admin@example.com', password: 'errada' });
    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body.message).toBe('Usuário ou senha inválidos.');

    const okRes = await request(app)
      .post('/auth/login')
      .send({ email: 'admin@example.com', password: '123456' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.message).toBe('Login realizado com sucesso!');
    expect(okRes.body.user.id).toBe(1);
    expect(okRes.body.user.email).toBe('admin@example.com');
    expect(typeof okRes.body.user.token).toBe('string');
  });
});
