import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import * as yup from 'yup';
import { AppDataSource } from '../data-source';
import { config } from '../config';
import { AppError } from '../errors';
import { AuthRequest, requireAuth, verifyToken } from '../middleware/auth';
import { asyncHandler, createRecoveryToken, hashRecoveryToken, validateBody } from '../utils';
import { Situation } from '../entity/Situation';
import { Users } from '../entity/Users';
import { AuthService } from '../services/AuthService';

const router = Router();
const users = (): ReturnType<typeof AppDataSource.getRepository<Users>> =>
  AppDataSource.getRepository(Users);

const registerSchema = yup.object({
  name: yup.string().trim().min(2).max(120).required(),
  email: yup.string().trim().lowercase().email().max(180).required(),
  password: yup.string().min(8).max(100).required(),
});

const forgotSchema = yup.object({
  email: yup.string().trim().lowercase().email().required(),
});

const resetSchema = yup.object({
  token: yup.string().length(64).required(),
  newPassword: yup.string().min(8).max(100).required(),
});

const publicUser = (user: Users) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const signToken = (user: Users): string =>
  jwt.sign({ userId: user.id }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'],
  });

router.post(
  '/register',
  asyncHandler(async (req: Request, res: Response) => {
    const input = await validateBody(registerSchema, req.body);
    const email = input.email.toLowerCase();
    const repository = users();
    if (await repository.findOne({ where: { email } })) {
      throw new AppError('Já existe um usuário com este e-mail.', 409);
    }

    const user = repository.create({
      name: input.name,
      email,
      password: await bcrypt.hash(input.password, 10),
      recoveryTokenHash: null,
      recoveryTokenExpiresAt: null,
    });
    await repository.save(user);
    res.status(201).json({ user: publicUser(user), token: signToken(user) });
  }),
);

router.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body ?? {};

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string' || !email.trim()) {
      res.status(400).json({ message: 'E-mail e senha são obrigatórios.' });
      return;
    }

    const authService = new AuthService();
    const userData = await authService.login(email, password);

    res.status(200).json({
      message: 'Login realizado com sucesso!',
      user: userData,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao realizar login.';
    res.status(401).json({ message });
  }
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const user = await users().findOneBy({ id: req.userId });
    if (!user) throw new AppError('Usuário não encontrado.', 404);
    res.json({ user: publicUser(user) });
  }),
);

router.post(
  '/forgot-password',
  asyncHandler(async (req: Request, res: Response) => {
    const input = await validateBody(forgotSchema, req.body);
    const user = await users().findOne({ where: { email: input.email.toLowerCase() } });
    const response: { message: string; resetToken?: string; resetUrl?: string } = {
      message: 'Se o e-mail estiver cadastrado, as instruções de recuperação foram geradas.',
    };

    if (!user) {
      res.json(response);
      return;
    }

    const token = createRecoveryToken();
    user.recoveryTokenHash = hashRecoveryToken(token);
    user.recoveryTokenExpiresAt = new Date(
      Date.now() + config.recoveryTokenExpiresMinutes * 60 * 1000,
    );
    await users().save(user);

    if (config.nodeEnv !== 'production') {
      response.resetToken = token;
      response.resetUrl = `/auth/reset-password?token=${token}`;
    }
    res.json(response);
  }),
);

router.post(
  '/reset-password',
  asyncHandler(async (req: Request, res: Response) => {
    const input = await validateBody(resetSchema, req.body);
    const user = await users().findOne({
      where: { recoveryTokenHash: hashRecoveryToken(input.token) },
    });
    if (!user || !user.recoveryTokenExpiresAt || user.recoveryTokenExpiresAt <= new Date()) {
      throw new AppError('Token de recuperação inválido ou expirado.', 400);
    }

    user.password = await bcrypt.hash(input.newPassword, 10);
    user.recoveryTokenHash = null;
    user.recoveryTokenExpiresAt = null;
    await users().save(user);
    res.json({ message: 'Senha redefinida com sucesso.' });
  }),
);

const recoverPasswordSchema = yup.object({
  email: yup
    .string()
    .trim()
    .lowercase()
    .required('O campo e-mail é obrigatório.')
    .email('Informe um e-mail válido.'),
  urlRecoverPassword: yup
    .string()
    .trim()
    .required('O campo urlRecoverPassword é obrigatório.'),
});

export const recoverPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await recoverPasswordSchema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOne({
      where: { email: data.email },
    });

    if (!user) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    user.recoverPassword = crypto.randomBytes(32).toString('hex');
    await userRepository.save(user);

    const recoverUrl = `${data.urlRecoverPassword}?key=${user.recoverPassword}&email=${data.email}`;

    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT),
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    const messageContent = {
      from: process.env.EMAIL_FROM,
      to: data.email,
      subject: 'Recuperar senha',
      text: `Prezado(a) ${user.name},\n\nRecebemos sua solicitação de alteração de senha. Acesse o link para criar uma nova senha:\n\n${recoverUrl}`,
      html: `<p>Prezado(a) ${user.name},</p><p>Recebemos sua solicitação de alteração de senha. Clique ou copie o link abaixo para criar uma nova senha:</p><p><a href="${recoverUrl}">${recoverUrl}</a></p>`,
    };

    try {
      await transporter.sendMail(messageContent);
    } catch {
      res.status(400).json({
        message: `E-mail não enviado, tente novamente ou contate ${process.env.EMAIL_ADM}.`,
      });
      return;
    }

    res.status(200).json({
      message: 'E-mail enviado! Verifique sua caixa de entrada.',
    });
  } catch (error: unknown) {
    if (error instanceof yup.ValidationError) {
      res.status(400).json({
        message: error.errors?.[0] || error.message,
        errors: error.errors,
      });
      return;
    }

    const message = error instanceof Error ? error.message : 'Erro ao gerar link de recuperação de senha.';
    res.status(500).json({ message });
  }
};

const validateRecoverPasswordSchema = yup.object({
  email: yup
    .string()
    .trim()
    .lowercase()
    .required('O campo e-mail é obrigatório.')
    .email('Informe um e-mail válido.'),
  recoverPassword: yup
    .string()
    .trim()
    .required('O campo recoverPassword é obrigatório.'),
});

const updatePasswordSchema = yup.object({
  email: yup
    .string()
    .trim()
    .lowercase()
    .required('O campo e-mail é obrigatório.')
    .email('Informe um e-mail válido.'),
  recoverPassword: yup
    .string()
    .trim()
    .required('O campo recoverPassword é obrigatório.'),
  password: yup
    .string()
    .required('O campo senha é obrigatório.')
    .min(6, 'O campo senha deve ter no mínimo 6 caracteres.'),
});

const handleRecoverValidationError = (res: Response, error: unknown, fallbackMessage: string): void => {
  if (error instanceof yup.ValidationError) {
    res.status(400).json({
      message: error.errors?.[0] || error.message,
      errors: error.errors,
    });
    return;
  }

  const message = error instanceof Error ? error.message : fallbackMessage;
  res.status(500).json({ message });
};

export const validateRecoverPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await validateRecoverPasswordSchema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOne({
      where: {
        email: data.email,
        recoverPassword: data.recoverPassword,
      },
    });

    if (!user) {
      res.status(400).json({ message: 'A chave de recuperação de senha é inválida!' });
      return;
    }

    res.status(200).json({ message: 'A chave de recuperação de senha é válida!' });
  } catch (error: unknown) {
    handleRecoverValidationError(res, error, 'Erro ao validar chave de recuperação de senha.');
  }
};

export const updatePassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await updatePasswordSchema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOne({
      where: {
        email: data.email,
        recoverPassword: data.recoverPassword,
      },
    });

    if (!user) {
      res.status(400).json({ message: 'A chave de recuperação de senha é inválida!' });
      return;
    }

    userRepository.merge(user, {
      password: data.password,
      recoverPassword: null,
    });
    await userRepository.save(user);

    res.status(200).json({ message: 'Senha atualizada com sucesso!' });
  } catch (error: unknown) {
    handleRecoverValidationError(res, error, 'Erro ao atualizar senha.');
  }
};

const newUserSchema = yup.object({
  name: yup
    .string()
    .trim()
    .required('O campo nome é obrigatório.')
    .min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  email: yup
    .string()
    .trim()
    .lowercase()
    .required('O campo e-mail é obrigatório.')
    .email('Informe um e-mail válido.'),
  password: yup
    .string()
    .required('O campo senha é obrigatório.')
    .min(6, 'O campo senha deve ter no mínimo 6 caracteres.'),
  situation: yup
    .number()
    .typeError('O campo situação deve ser um ID numérico válido.')
    .integer('O campo situação deve ser um número inteiro.')
    .positive('O campo situação deve ser um ID válido.')
    .default(1),
});

export const validateTokenHandler = (req: AuthRequest, res: Response): void => {
  res.status(200).json({
    message: 'Token válido!',
    userId: req.user?.id ?? req.userId,
  });
};

export const createNewUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await newUserSchema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    const userRepository = AppDataSource.getRepository(Users);
    const existingUser = await userRepository.findOne({
      where: { email: data.email },
    });

    if (existingUser) {
      res.status(400).json({ message: 'Já existe um usuário cadastrado com este e-mail.' });
      return;
    }

    const situationRepository = AppDataSource.getRepository(Situation);
    const situation = await situationRepository.findOneBy({ id: data.situation });

    if (!situation) {
      res.status(400).json({ message: 'Situação informada não encontrada.' });
      return;
    }

    const newUser = userRepository.create({
      name: data.name,
      email: data.email,
      password: data.password,
      situationId: situation.id,
      situation,
    });

    await userRepository.save(newUser);

    res.status(201).json({
      message: 'Usuário cadastrado com sucesso!',
      user: newUser,
    });
  } catch (error: unknown) {
    handleRecoverValidationError(res, error, 'Erro ao cadastrar usuário.');
  }
};

router.post('/recover-password', recoverPassword);
router.post('/validate-recover-password', validateRecoverPassword);
router.put('/update-password', updatePassword);
router.get('/validate-token', verifyToken, validateTokenHandler);
router.post('/new-user', createNewUser);

export const AuthController = router;
export default router;
