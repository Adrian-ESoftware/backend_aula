import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { AppDataSource } from '../src/data-source';
import { Situation } from '../src/entity/Situation';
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

  it('POST /recover-password valida Yup (400), retorna 404 para e-mail inexistente, 400 se envio falhar e 200 ao enviar e-mail', async () => {
    const emptyRes = await request(app).post('/recover-password').send({});
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.errors.length).toBeGreaterThanOrEqual(2);

    const user = new Users();
    user.id = 1;
    user.name = 'Admin';
    user.email = 'admin@example.com';

    const mockRepo = {
      findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user).mockResolvedValueOnce(user),
      save: vi.fn(async (u: any) => u),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const notFoundRes = await request(app).post('/recover-password').send({
      email: 'naoexiste@example.com',
      urlRecoverPassword: 'http://localhost:3000/update-password',
    });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.message).toBe('Usuário não encontrado.');

    process.env.EMAIL_ADM = 'adm@example.com';
    const sendMailMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('SMTP error'))
      .mockResolvedValueOnce({ messageId: '123' });
    vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail: sendMailMock } as any);

    const failMailRes = await request(app).post('/recover-password').send({
      email: 'admin@example.com',
      urlRecoverPassword: 'http://localhost:3000/update-password',
    });
    expect(failMailRes.status).toBe(400);
    expect(failMailRes.body.message).toContain('adm@example.com');

    const okRes = await request(app).post('/recover-password').send({
      email: 'admin@example.com',
      urlRecoverPassword: 'http://localhost:3000/update-password',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.message).toBe('E-mail enviado! Verifique sua caixa de entrada.');
    expect(user.recoverPassword).toMatch(/^[a-f0-9]{64}$/);
    expect(sendMailMock).toHaveBeenCalledTimes(2);
    expect(sendMailMock.mock.calls[1][0].html).toContain(
      `http://localhost:3000/update-password?key=${user.recoverPassword}&email=admin@example.com`,
    );
  });

  it('Users.hashPassword criptografa senha em texto plano e evita duplo hash', async () => {
    const user = new Users();
    user.password = '123456';
    await user.hashPassword();

    expect(user.password).toMatch(/^\$2[aby]\$/);
    const firstHash = user.password;

    await user.hashPassword();
    expect(user.password).toBe(firstHash);
  });

  it('POST /validate-recover-password valida Yup (400), retorna 400 para chave inválida e 200 para chave válida', async () => {
    const emptyRes = await request(app).post('/validate-recover-password').send({});
    expect(emptyRes.status).toBe(400);

    const user = new Users();
    user.id = 1;
    user.email = 'admin@example.com';
    user.recoverPassword = 'valid-key-123';

    const mockRepo = {
      findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const invalidRes = await request(app).post('/validate-recover-password').send({
      email: 'admin@example.com',
      recoverPassword: 'wrong-key',
    });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.message).toBe('A chave de recuperação de senha é inválida!');

    const okRes = await request(app).post('/validate-recover-password').send({
      email: 'admin@example.com',
      recoverPassword: 'valid-key-123',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.message).toBe('A chave de recuperação de senha é válida!');
  });

  it('PUT /update-password valida Yup (400), retorna 400 para chave inválida, atualiza senha e limpa recoverPassword (200)', async () => {
    const emptyRes = await request(app).put('/update-password').send({
      email: 'admin@example.com',
      recoverPassword: 'key',
      password: '123',
    });
    expect(emptyRes.status).toBe(400);

    const user = new Users();
    user.id = 1;
    user.email = 'admin@example.com';
    user.recoverPassword = 'valid-key-123';
    user.password = 'old-hash';

    const mockRepo = {
      findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user),
      merge: vi.fn((entity: any, partial: any) => Object.assign(entity, partial)),
      save: vi.fn(async (u: any) => u),
    };
    vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockRepo as any);

    const invalidRes = await request(app).put('/update-password').send({
      email: 'admin@example.com',
      recoverPassword: 'wrong-key',
      password: 'novaSenha123',
    });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.message).toBe('A chave de recuperação de senha é inválida!');

    const okRes = await request(app).put('/update-password').send({
      email: 'admin@example.com',
      recoverPassword: 'valid-key-123',
      password: 'novaSenha123',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.message).toBe('Senha atualizada com sucesso!');
    expect(user.password).toBe('novaSenha123');
    expect(user.recoverPassword).toBeNull();
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  it('GET /validate-token retorna 401 sem token/inválido e 200 com userId para token válido', async () => {
    process.env.JWT_SECRET = 'test-secret-key';

    const noTokenRes = await request(app).get('/validate-token');
    expect(noTokenRes.status).toBe(401);

    const badTokenRes = await request(app)
      .get('/validate-token')
      .set('Authorization', 'Bearer invalid-token');
    expect(badTokenRes.status).toBe(401);

    const validToken = jwt.sign({ id: 7, userId: 7 }, 'test-secret-key', { expiresIn: '1h' });
    const okRes = await request(app)
      .get('/validate-token')
      .set('Authorization', `Bearer ${validToken}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({
      message: 'Token válido!',
      userId: 7,
    });
  });

  it('POST /new-user permite cadastro público com situação padrão 1 e bloqueia e-mail duplicado', async () => {
    const mockUsersRepo = {
      findOne: vi.fn().mockResolvedValueOnce({ id: 1, email: 'dup@example.com' }).mockResolvedValueOnce(null),
      create: vi.fn((data: any) => ({ id: 10, ...data })),
      save: vi.fn(async (u: any) => u),
    };
    const mockSituationRepo = {
      findOneBy: vi.fn().mockResolvedValue({ id: 1, nameSituation: 'Ativo' }),
    };

    vi.spyOn(AppDataSource, 'getRepository').mockImplementation((entity: any) => {
      if (entity === Users) return mockUsersRepo as any;
      if (entity === Situation) return mockSituationRepo as any;
      return {} as any;
    });

    const invalidRes = await request(app).post('/new-user').send({ name: 'Jo', email: 'bad', password: '123' });
    expect(invalidRes.status).toBe(400);

    const dupRes = await request(app).post('/new-user').send({
      name: 'Usuário Novo',
      email: 'dup@example.com',
      password: '123456',
    });
    expect(dupRes.status).toBe(400);

    const okRes = await request(app).post('/new-user').send({
      name: 'Usuário Novo',
      email: 'novo@example.com',
      password: '123456',
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.message).toBe('Usuário cadastrado com sucesso!');
    expect(okRes.body.user.situationId).toBe(1);
  });
});
