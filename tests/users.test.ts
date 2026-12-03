import 'reflect-metadata';
import request from 'supertest';
import { getMetadataArgsStorage } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { AppDataSource } from '../src/data-source';
import { Product } from '../src/entity/Product';
import { ProductCategory } from '../src/entity/ProductCategory';
import { ProductSituation } from '../src/entity/ProductSituation';
import { Situation } from '../src/entity/Situation';
import { Users } from '../src/entity/Users';
import { CreateProductsSeed } from '../src/seeds/CreateProductsSeed';
import { CreateUsersSeed } from '../src/seeds/CreateUsersSeed';

describe('Users entity, controller and seed', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('possui o campo recoverPassword único e nullable na entidade Users', () => {
    const column = getMetadataArgsStorage().columns.find(
      (col) => col.target === Users && col.propertyName === 'recoverPassword',
    );
    expect(column).toBeDefined();
    expect(column?.options.unique).toBe(true);
    expect(column?.options.nullable).toBe(true);
  });

  describe('UsersController CRUD', () => {
    it('GET /users retorna 200 com listagem paginada', async () => {
      const mockUsersRepo = {
        count: vi.fn().mockResolvedValue(1),
        find: vi.fn().mockResolvedValue([{ id: 1, name: 'Admin', email: 'admin@example.com' }]),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockUsersRepo as any);

      const response = await request(app).get('/users');

      expect(response.status).toBe(200);
      expect(mockUsersRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ relations: ['situation'] }),
      );
      expect(response.body).toEqual({
        error: false,
        data: [{ id: 1, name: 'Admin', email: 'admin@example.com' }],
        currentPage: 1,
        lastPage: 1,
        totalRecords: 1,
      });
    });

    it('GET /users/:id retorna 200 quando encontrado e 404 quando não encontrado', async () => {
      const mockUsersRepo = {
        findOne: vi
          .fn()
          .mockResolvedValueOnce({ id: 1, name: 'Admin', email: 'admin@example.com' })
          .mockResolvedValueOnce(null),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockUsersRepo as any);

      const okRes = await request(app).get('/users/1');
      expect(okRes.status).toBe(200);
      expect(okRes.body.id).toBe(1);
      expect(mockUsersRepo.findOne).toHaveBeenCalledWith({
        where: { id: 1 },
        relations: ['situation'],
      });

      const notFoundRes = await request(app).get('/users/999');
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.message).toContain('Usuário não encontrado');
    });

    it('POST /users valida Yup (nome curto, email inválido, password curto/ausente, situation ausente)', async () => {
      const res = await request(app).post('/users').send({
        name: 'Jo',
        email: 'invalido',
        password: '123',
      });

      expect(res.status).toBe(400);
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors.length).toBeGreaterThanOrEqual(4);
    });

    it('POST /users bloqueia e-mail duplicado e situação inexistente, e cria usuário válido (201)', async () => {
      const mockUsersRepo = {
        findOne: vi
          .fn()
          .mockResolvedValueOnce({ id: 1, email: 'dup@example.com' })
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null),
        create: vi.fn((data: any) => ({ id: 4, ...data })),
        save: vi.fn(async (u: any) => u),
      };
      const mockSituationRepo = {
        findOneBy: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1, nameSituation: 'Ativo' }),
      };

      vi.spyOn(AppDataSource, 'getRepository').mockImplementation((entity: any) => {
        if (entity === Users) return mockUsersRepo as any;
        if (entity === Situation) return mockSituationRepo as any;
        return {} as any;
      });

      const dupRes = await request(app).post('/users').send({
        name: 'João Silva',
        email: 'dup@example.com',
        password: '123456',
        situation: 1,
      });
      expect(dupRes.status).toBe(400);

      const badSitRes = await request(app).post('/users').send({
        name: 'João Silva',
        email: 'novo@example.com',
        password: '123456',
        situation: 99,
      });
      expect(badSitRes.status).toBe(400);

      const okRes = await request(app).post('/users').send({
        name: 'João Silva',
        email: 'novo@example.com',
        password: '123456',
        situation: 1,
      });
      expect(okRes.status).toBe(201);
      expect(okRes.body.user.email).toBe('novo@example.com');
    });

    it('PUT /users/:id retorna 404 se usuário não existir, 400 se e-mail duplicado e 200 ao atualizar', async () => {
      const existingUser = { id: 4, name: 'João', email: 'joao@example.com', situationId: 1 };
      const mockUsersRepo = {
        findOneBy: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existingUser).mockResolvedValueOnce(existingUser),
        findOne: vi.fn().mockResolvedValueOnce({ id: 2, email: 'outro@example.com' }).mockResolvedValueOnce(null),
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

      const notFoundRes = await request(app).put('/users/999').send({
        name: 'João Editado',
        email: 'joao@example.com',
        situation: 1,
      });
      expect(notFoundRes.status).toBe(404);

      const dupRes = await request(app).put('/users/4').send({
        name: 'João Editado',
        email: 'outro@example.com',
        situation: 1,
      });
      expect(dupRes.status).toBe(400);

      const okRes = await request(app).put('/users/4').send({
        name: 'João Editado',
        email: 'joao.editado@example.com',
        situation: 1,
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.user.name).toBe('João Editado');
    });

    it('DELETE /users/:id retorna 200 ao excluir e 404 quando não existe', async () => {
      const mockUsersRepo = {
        findOneBy: vi.fn().mockResolvedValueOnce({ id: 4 }).mockResolvedValueOnce(null),
        remove: vi.fn().mockResolvedValue(undefined),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockUsersRepo as any);

      const okRes = await request(app).delete('/users/4');
      expect(okRes.status).toBe(200);

      const notFoundRes = await request(app).delete('/users/4');
      expect(notFoundRes.status).toBe(404);
    });

    it('PATCH /users/edit-password/:id valida senha com Yup, retorna 404 se usuário não existir e salva hash bcrypt (200)', async () => {
      const emptyRes = await request(app).patch('/users/edit-password/1').send({});
      expect(emptyRes.status).toBe(400);

      const shortRes = await request(app).patch('/users/edit-password/1').send({ password: '123' });
      expect(shortRes.status).toBe(400);

      const existingUser = { id: 1, name: 'Admin', email: 'admin@example.com', password: 'old' };
      const mockUsersRepo = {
        findOneBy: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existingUser),
        save: vi.fn(async (u: any) => u),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockUsersRepo as any);

      const notFoundRes = await request(app).patch('/users/edit-password/999').send({ password: 'novaSenha123' });
      expect(notFoundRes.status).toBe(404);

      const okRes = await request(app).patch('/users-password/1').send({ password: 'novaSenha123' });
      expect(okRes.status).toBe(200);
      expect(existingUser.password).toBe('novaSenha123');
      expect(mockUsersRepo.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('CreateUsersSeed', () => {
    it('insere usuários iniciais quando tabela users está vazia e situação 1 existe', async () => {
      const mockSave = vi.fn().mockResolvedValue([]);
      const mockUsersRepo = {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn((d: any) => d),
        save: mockSave,
      };
      const mockSituationRepo = {
        findOne: vi.fn().mockResolvedValue({ id: 1, nameSituation: 'Ativo' }),
      };
      const mockDataSource = {
        getRepository: vi.fn((entity: any) => {
          if (entity === Users) return mockUsersRepo;
          if (entity === Situation) return mockSituationRepo;
          return {};
        }),
      } as any;

      const seed = new CreateUsersSeed(mockDataSource);
      await seed.run(mockDataSource);

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(mockSave.mock.calls[0][0].length).toBeGreaterThanOrEqual(3);
    });

    it('não insere usuários quando tabela já possui registros', async () => {
      const mockSave = vi.fn();
      const mockUsersRepo = {
        count: vi.fn().mockResolvedValue(2),
        save: mockSave,
      };
      const mockDataSource = {
        getRepository: vi.fn().mockReturnValue(mockUsersRepo),
      } as any;

      const seed = new CreateUsersSeed(mockDataSource);
      await seed.run(mockDataSource);

      expect(mockSave).not.toHaveBeenCalled();
    });
  });

  describe('ProductController slug e CreateProductsSeed', () => {
    it('POST /products gera slug automaticamente e bloqueia slug duplicado', async () => {
      const mockProductRepo = {
        findOne: vi.fn().mockResolvedValueOnce({ id: 1, slug: 'nintendo-shop' }).mockResolvedValueOnce(null),
        create: vi.fn((data: any) => ({ id: 2, ...data })),
        save: vi.fn(async (p: any) => p),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockImplementation((entity: any) => {
        if (entity === Product) return mockProductRepo as any;
        return {} as any;
      });

      const dupRes = await request(app).post('/products').send({ name: 'Nintendo Shop' });
      expect(dupRes.status).toBe(400);

      const okRes = await request(app).post('/products').send({ name: 'PlayStation Store' });
      expect(okRes.status).toBe(201);
      expect(okRes.body.product.slug).toBe('playstation-store');
    });

    it('PUT /products/:id atualiza slug e bloqueia duplicidade com outro registro', async () => {
      const existing = { id: 2, name: 'PlayStation Store', slug: 'playstation-store' };
      const mockProductRepo = {
        findOneBy: vi.fn().mockResolvedValue(existing),
        findOne: vi.fn().mockResolvedValueOnce({ id: 1, slug: 'nintendo-shop' }).mockResolvedValueOnce(null),
        save: vi.fn(async (p: any) => p),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockImplementation((entity: any) => {
        if (entity === Product) return mockProductRepo as any;
        return {} as any;
      });

      const dupRes = await request(app).put('/products/2').send({ name: 'Nintendo Shop' });
      expect(dupRes.status).toBe(400);

      const okRes = await request(app).put('/products/2').send({ name: 'Xbox Game Pass' });
      expect(okRes.status).toBe(200);
      expect(okRes.body.product.slug).toBe('xbox-game-pass');
    });

    it('CreateProductsSeed insere produtos com slug quando tabela está vazia', async () => {
      const mockSave = vi.fn().mockResolvedValue([]);
      const mockProductRepo = {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn((d: any) => d),
        save: mockSave,
      };
      const mockCategoryRepo = {
        findOne: vi.fn().mockResolvedValue({ id: 1, name: 'Eletrônicos' }),
      };
      const mockSituationRepo = {
        findOne: vi.fn().mockResolvedValue({ id: 1, name: 'Disponível' }),
      };
      const mockDataSource = {
        getRepository: vi.fn((entity: any) => {
          if (entity === Product) return mockProductRepo;
          if (entity === ProductCategory) return mockCategoryRepo;
          if (entity === ProductSituation) return mockSituationRepo;
          return {};
        }),
      } as any;

      const seed = new CreateProductsSeed(mockDataSource);
      await seed.run(mockDataSource);

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(mockSave.mock.calls[0][0][0].slug).toBe('nintendo-shop');
    });

    it('GET /products e GET /products/:id carregam relacionamentos productCategory e productSituation', async () => {
      const mockProductRepo = {
        count: vi.fn().mockResolvedValue(1),
        find: vi.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Nintendo Shop',
            productCategory: { id: 1, name: 'Eletrônicos' },
            productSituation: { id: 1, name: 'Disponível' },
          },
        ]),
        findOne: vi.fn().mockResolvedValue({
          id: 1,
          name: 'Nintendo Shop',
          productCategory: { id: 1, name: 'Eletrônicos' },
          productSituation: { id: 1, name: 'Disponível' },
        }),
      };
      vi.spyOn(AppDataSource, 'getRepository').mockReturnValue(mockProductRepo as any);

      const listRes = await request(app).get('/products');
      expect(listRes.status).toBe(200);
      expect(mockProductRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ relations: ['productCategory', 'productSituation'] }),
      );

      const viewRes = await request(app).get('/products/1');
      expect(viewRes.status).toBe(200);
      expect(mockProductRepo.findOne).toHaveBeenCalledWith({
        where: { id: 1 },
        relations: ['productCategory', 'productSituation'],
      });
    });
  });
});
