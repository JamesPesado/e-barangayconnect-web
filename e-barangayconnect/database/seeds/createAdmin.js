require('dotenv').config({ path: require('node:path').resolve(__dirname, '..', '..', '.env.local') });
const bcrypt = require('bcryptjs');
const { connectDatabase } = require('../config/db');
const Resident = require('../models/Resident');
const { getNextSequence } = require('../models/Counter');

async function createAdmin() {
  await connectDatabase();

  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env.local');
  }

  const existing = await Resident.findOne({ email }).lean();
  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error('ADMIN_EMAIL already belongs to a non-admin account.');
    }
    console.log(`Admin already exists: ${email}`);
    await require('mongoose').disconnect();
    return;
  }

  const residentIdNumber = await getNextSequence('resident');
  const residentId = `RES-${String(residentIdNumber).padStart(3, '0')}`;
  const passwordHash = await bcrypt.hash(password, 12);

  await Resident.create({
    residentId,
    fullName: 'James Eduard C. Pesado',
    email,
    password: passwordHash,
    contactNumber: 'N/A',
    address: 'Barangay Office',
    verificationStatus: 'Verified',
    role: 'admin',
  });

  console.log(`Created admin: ${email}`);
  await require('mongoose').disconnect();
}

createAdmin().catch(async (error) => {
  console.error(error);
  try {
    await require('mongoose').disconnect();
  } catch (_) {}
  process.exit(1);
});
