import { hashPassword } from '../services/auth.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../middleware/logger.js';
import { THEATERS } from './theaters.data.js';

// ═══════════════════════════════════════════════════════════════════════════
// Production bootstrap: makes a fresh database usable, never touches a used one.
//   • theatres and screens are created only when there are none
//   • an admin is created only when ADMIN_EMAIL + ADMIN_PASSWORD are set and
//     no user with that email exists (the password is never reset here)
// Unlike prisma/seed.ts (dev only) it deletes nothing and has no default password.
// ═══════════════════════════════════════════════════════════════════════════
export async function bootstrapDatabase(): Promise<void> {
  if ((await prisma.theater.count()) === 0) {
    for (const t of THEATERS) {
      await prisma.theater.create({
        data: {
          id: t.id,
          name: t.name,
          city: 'Ahmedabad',
          address: t.address,
          totalScreens: t.screens.length,
          screens: {
            create: t.screens.map((s) => ({ id: s.id, name: s.name, rows: s.rows, cols: s.cols, seatLayout: s.seatLayout })),
          },
        },
      });
    }
    logger.info(`🏛️ Bootstrap: created ${THEATERS.length} theatres`);
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    if (password.length < 12) {
      logger.warn('Bootstrap: ADMIN_PASSWORD shorter than 12 characters, admin not created');
    } else if (!(await prisma.user.findUnique({ where: { email } }))) {
      await prisma.user.create({
        data: { email, name: 'Admin', passwordHash: await hashPassword(password), role: 'ADMIN', emailVerified: true },
      });
      logger.info(`👤 Bootstrap: admin account created for ${email}`);
    }
  }
}
