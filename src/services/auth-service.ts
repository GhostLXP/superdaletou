import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { VirtualAccount } from '../types.js';
import type { VirtualAccountRepository } from '../repositories/virtual-account-repository.js';

const scrypt = promisify(crypto.scrypt);

function normalizeUsername(value: unknown): string {
  const username = String(value ?? '').trim().toLowerCase();

  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    throw new Error('用户名需为 3-24 位小写字母、数字或下划线');
  }

  return username;
}

function normalizePassword(value: unknown): string {
  const password = String(value ?? '');

  if (password.length < 6 || password.length > 72) {
    throw new Error('密码长度需为 6-72 位');
  }

  return password;
}

function safeAccount(account: VirtualAccount): Omit<VirtualAccount, 'passwordHash' | 'token'> {
  const { passwordHash: _passwordHash, token: _token, ...safe } = account;
  return safe;
}

export class AuthService {
  constructor(private readonly accountRepository: VirtualAccountRepository) {}

  async register(input: unknown): Promise<{
    token: string;
    account: Omit<VirtualAccount, 'passwordHash' | 'token'>;
  }> {
    const payload = input as { username?: unknown; password?: unknown; displayName?: unknown };
    const username = normalizeUsername(payload.username);
    const password = normalizePassword(payload.password);
    const displayName = String(payload.displayName ?? username).trim() || username;

    if (this.accountRepository.getByUsername(username)) {
      throw new Error('用户名已存在');
    }

    const token = this.createToken();
    const account = this.accountRepository.createAccount({
      id: this.createId('acct'),
      username,
      displayName,
      passwordHash: await this.hashPassword(password),
      token
    });

    return {
      token,
      account: safeAccount(account)
    };
  }

  async login(input: unknown): Promise<{
    token: string;
    account: Omit<VirtualAccount, 'passwordHash' | 'token'>;
  }> {
    const payload = input as { username?: unknown; password?: unknown };
    const username = normalizeUsername(payload.username);
    const password = normalizePassword(payload.password);
    const account = this.accountRepository.getByUsername(username);

    if (!account || !(await this.verifyPassword(password, account.passwordHash))) {
      throw new Error('用户名或密码错误');
    }

    const token = this.createToken();
    const updated = this.accountRepository.setToken(account.id, token);

    return {
      token,
      account: safeAccount(updated)
    };
  }

  getByToken(token: string): Omit<VirtualAccount, 'passwordHash' | 'token'> | null {
    const account = this.accountRepository.getByToken(token);
    return account ? safeAccount(account) : null;
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
    return `${salt}:${derivedKey.toString('hex')}`;
  }

  private async verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    const [salt, key] = passwordHash.split(':');

    if (!salt || !key) {
      return false;
    }

    const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
    const storedKey = Buffer.from(key, 'hex');

    return storedKey.length === derivedKey.length && crypto.timingSafeEqual(storedKey, derivedKey);
  }

  private createToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private createId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
