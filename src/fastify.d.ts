import type { VirtualAccount } from './types.js';

declare module 'fastify' {
  interface FastifyRequest {
    account: Omit<VirtualAccount, 'passwordHash' | 'token'>;
  }
}
