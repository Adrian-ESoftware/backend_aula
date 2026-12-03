import bcrypt from 'bcryptjs';
import { Request, Response, Router } from 'express';
import { Not } from 'typeorm';
import * as yup from 'yup';
import { AppDataSource } from '../data-source';
import { Situation } from '../entity/Situation';
import { Users } from '../entity/Users';
import { PaginationService } from '../services/pagination.service';

const router = Router();

const baseUserFields = {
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
  situation: yup
    .number()
    .typeError('O campo situação deve ser um ID numérico válido.')
    .integer('O campo situação deve ser um número inteiro.')
    .positive('O campo situação deve ser um ID válido.')
    .required('O campo situação é obrigatório.'),
};

const createUserSchema = yup.object({
  ...baseUserFields,
  password: yup
    .string()
    .required('O campo senha é obrigatório.')
    .min(6, 'O campo senha deve ter no mínimo 6 caracteres.'),
});

const updateUserSchema = yup.object({
  ...baseUserFields,
});

const editPasswordSchema = yup.object({
  password: yup
    .string()
    .required('O campo senha é obrigatório.')
    .min(6, 'O campo senha deve ter no mínimo 6 caracteres.'),
});

const parseUserId = (rawId: string | string[]): number | null => {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
};

const handleValidationOrServerError = (res: Response, error: unknown, fallbackMessage: string): void => {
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

// 1. GET /users - Listagem paginada
router.get('/users', async (req: Request, res: Response): Promise<void> => {
  try {
    const userRepository = AppDataSource.getRepository(Users);
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;

    const result = await PaginationService.paginate(
      userRepository,
      page,
      limit,
      { id: 'DESC' },
      { situation: true },
    );

    res.status(200).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao listar usuários.';
    res.status(500).json({ error: true, message });
  }
});

// 2. GET /users/:id - Visualização única
router.get('/users/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOne({
      where: { id },
      relations: { situation: true },
    });

    if (!user) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    res.status(200).json(user);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao visualizar usuário.';
    res.status(500).json({ message });
  }
});

// 3. POST /users - Cadastro com validação Yup
router.post('/users', async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await createUserSchema.validate(req.body, { abortEarly: false, stripUnknown: true });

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

    const hashedPassword = await bcrypt.hash(data.password, 10);

    const newUser = userRepository.create({
      name: data.name,
      email: data.email,
      password: hashedPassword,
      situationId: situation.id,
      situation,
    });

    await userRepository.save(newUser);

    res.status(201).json({
      message: 'Usuário cadastrado com sucesso!',
      user: newUser,
    });
  } catch (error: unknown) {
    handleValidationOrServerError(res, error, 'Erro ao cadastrar usuário.');
  }
});

// 4. PUT /users/:id - Edição com validação de unicidade
router.put('/users/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) {
      res.status(400).json({ message: 'ID de usuário inválido.' });
      return;
    }

    const data = await updateUserSchema.validate(req.body, { abortEarly: false, stripUnknown: true });

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOneBy({ id });

    if (!user) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    const existingEmail = await userRepository.findOne({
      where: {
        email: data.email,
        id: Not(id),
      },
    });

    if (existingEmail) {
      res.status(400).json({ message: 'Já existe outro usuário cadastrado com este e-mail.' });
      return;
    }

    const situationRepository = AppDataSource.getRepository(Situation);
    const situation = await situationRepository.findOneBy({ id: data.situation });

    if (!situation) {
      res.status(400).json({ message: 'Situação informada não encontrada.' });
      return;
    }

    user.name = data.name;
    user.email = data.email;
    user.situationId = situation.id;
    user.situation = situation;

    const updatedUser = await userRepository.save(user);

    res.status(200).json({
      message: 'Usuário atualizado com sucesso!',
      user: updatedUser,
    });
  } catch (error: unknown) {
    handleValidationOrServerError(res, error, 'Erro ao atualizar usuário.');
  }
});

// 5. PATCH /users/edit-password/:id e /users-password/:id - Alteração exclusiva de senha
const editUserPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) {
      res.status(400).json({ message: 'ID de usuário inválido.' });
      return;
    }

    const data = await editPasswordSchema.validate(req.body, { abortEarly: false, stripUnknown: true });

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOneBy({ id });

    if (!user) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    user.password = await bcrypt.hash(data.password, 10);
    await userRepository.save(user);

    res.status(200).json({ message: 'Senha atualizada com sucesso!' });
  } catch (error: unknown) {
    handleValidationOrServerError(res, error, 'Erro ao atualizar senha do usuário.');
  }
};

router.patch('/users/edit-password/:id', editUserPassword);
router.patch('/users-password/:id', editUserPassword);

// 6. DELETE /users/:id - Exclusão
router.delete('/users/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) {
      res.status(400).json({ message: 'ID de usuário inválido.' });
      return;
    }

    const userRepository = AppDataSource.getRepository(Users);
    const user = await userRepository.findOneBy({ id });

    if (!user) {
      res.status(404).json({ message: 'Usuário não encontrado.' });
      return;
    }

    await userRepository.remove(user);

    res.status(200).json({ message: 'Usuário removido com sucesso!' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao remover usuário.';
    res.status(500).json({ message });
  }
});

export const UsersController = router;
export default router;
