import type { AuthUser } from '../../middlewares/auth.js';

export function bookingScope({ role, id }: Pick<AuthUser, 'role' | 'id'>) {
  if (role === 'admin') return {};
  if (role === 'provider') return { courtSlot: { court: { providerId: id } } };
  return { userId: id };
}
