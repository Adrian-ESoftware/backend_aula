import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { AppDataSource } from '../data-source';
import { User } from '../entity/User';

export interface LoginResult {
  id: number;
  name: string;
  email: string;
  token: string;
}

export class AuthService {
  private userRepository = AppDataSource.getRepository(User);

  async login(email: string, password: string): Promise<LoginResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.userRepository.findOne({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new Error('Usuário ou senha inválidos.');
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      throw new Error('Usuário ou senha inválidos.');
    }

    const secret = process.env.JWT_SECRET || 'change-this-development-secret';
    const token = jwt.sign({ id: user.id, userId: user.id }, secret, {
      expiresIn: '7d',
    });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      token,
    };
  }
}

export default AuthService;
