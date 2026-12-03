import bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../data-source';
import { Situation } from '../entity/Situation';
import { Users } from '../entity/Users';

export class CreateUsersSeed {
  private dataSource: DataSource;

  constructor(dataSource: DataSource = AppDataSource) {
    this.dataSource = dataSource;
  }

  public async run(dataSource: DataSource = this.dataSource): Promise<void> {
    const userRepository = dataSource.getRepository(Users);
    const count = await userRepository.count();

    if (count > 0) {
      console.log('Tabela users já possui registros. Nenhuma seed foi inserida.');
      return;
    }

    const situationRepository = dataSource.getRepository(Situation);
    const situation = await situationRepository.findOne({ where: { id: 1 } });

    if (!situation) {
      console.warn('Situação inicial (id: 1) não encontrada. Nenhuma seed de usuários foi inserida.');
      return;
    }

    const defaultPassword = await bcrypt.hash('123456', 10);

    const defaultUsers = [
      userRepository.create({
        name: 'Administrador',
        email: 'admin@example.com',
        password: defaultPassword,
        situationId: situation.id,
        situation,
      }),
      userRepository.create({
        name: 'Usuário Teste',
        email: 'usuario@example.com',
        password: defaultPassword,
        situationId: situation.id,
        situation,
      }),
      userRepository.create({
        name: 'Maria Oliveira',
        email: 'maria@example.com',
        password: defaultPassword,
        situationId: situation.id,
        situation,
      }),
    ];

    await userRepository.save(defaultUsers);
    console.log('Usuários iniciais cadastrados com sucesso.');
  }

  public async execute(): Promise<void> {
    return this.run(this.dataSource);
  }
}

export default CreateUsersSeed;
