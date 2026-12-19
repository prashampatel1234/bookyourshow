import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role } from '@prisma/client';
import { hash } from 'argon2';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
import { THEATERS } from '../src/bootstrap/theaters.data.js';

async function main() {
  console.log('🌱 Seeding database...\n');

  // ── Create Admin User ───────────────────────────────────────
  const adminPassword = await hash('Admin@123456!', {
    type: 2,            // argon2id
    memoryCost: 65536,  // 64 MB
    timeCost: 3,
    parallelism: 4,
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@bookyourshow.com' },
    update: { passwordHash: adminPassword },
    create: {
      name: 'Admin User',
      email: 'admin@bookyourshow.com',
      passwordHash: adminPassword,
      emailVerified: true,
      role: Role.ADMIN,
    },
  });
  console.log(`✅ Admin user: ${admin.email} (password: Admin@123456!)`);

  // ── Create Test User ────────────────────────────────────────
  const testPassword = await hash('test123456', {
    type: 2,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const testUser = await prisma.user.upsert({
    where: { email: 'test@demo.com' },
    update: {},
    create: {
      name: 'Test User',
      email: 'test@demo.com',
      passwordHash: testPassword,
      emailVerified: true,
      role: Role.USER,
    },
  });
  console.log(`✅ Test user: ${testUser.email} (password: test123456)`);

  // ── Clean old theaters & screens ────────────────────────────
  // Must delete in correct FK order: payments → bookings → showtimes → screens → theaters
  await prisma.payment.deleteMany({});
  await prisma.booking.deleteMany({});
  await prisma.showtime.deleteMany({});
  await prisma.screen.deleteMany({});
  await prisma.theater.deleteMany({});
  console.log('🗑️  Cleared old theaters, screens, showtimes, bookings, and payments');

  // ── Create Theaters & Screens ───────────────────────────────
  for (const t of THEATERS) {
    const theater = await prisma.theater.create({
      data: {
        id: t.id,
        name: t.name,
        city: 'Ahmedabad',
        address: t.address,
        totalScreens: t.screens.length,
      },
    });
    console.log(`✅ Theater: ${theater.name} (${t.screens.length} screens)`);

    for (const s of t.screens) {
      await prisma.screen.create({
        data: {
          id: s.id,
          theaterId: theater.id,
          name: s.name,
          rows: s.rows,
          cols: s.cols,
          seatLayout: s.seatLayout,
        },
      });
      console.log(`   📺 ${s.name} (${s.format}) — ${s.rows} rows × ${s.cols} cols`);
    }
  }

  console.log('\n🎉 Seed completed successfully!');
  console.log('💡 Run the showtime generator to populate shows: npx tsx src/cron/generate-showtimes-now.ts');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('❌ Seed failed:', e);
    await prisma.$disconnect();
    process.exit(1);
  });
