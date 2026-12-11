require('dotenv').config({ path: require('node:path').resolve(__dirname, '..', '..', '.env.local') });

const { connectDatabase } = require('../config/db');
const Resident = require('../models/Resident');

async function backfillResidentFullNames() {
  await connectDatabase();
  const residents = await Resident.find({
    $or: [
      { fullName: { $exists: false } },
      { fullName: null },
      { fullName: '' },
    ],
  }).select('_id email');

  let updated = 0;
  for (const resident of residents) {
    const emailPrefix = String(resident.email || '').split('@')[0].trim();
    if (!emailPrefix) continue;
    resident.fullName = emailPrefix;
    await resident.save();
    updated += 1;
  }

  console.log(`Backfilled fullName for ${updated} resident record(s).`);
  await require('mongoose').disconnect();
}

backfillResidentFullNames().catch(async (error) => {
  console.error('Resident fullName backfill failed:', error.message);
  try {
    await require('mongoose').disconnect();
  } catch (_) {}
  process.exit(1);
});
