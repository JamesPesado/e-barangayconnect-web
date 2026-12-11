require('dotenv').config({ path: require('node:path').resolve(__dirname, '..', '..', '.env.local') });

const { connectDatabase } = require('../config/db');
const BarangaySettings = require('../models/BarangaySettings');
const DocumentTemplate = require('../models/DocumentTemplate');
const templates = require('../seeds/document-request-defaults.json');

async function up() {
  await connectDatabase();
  await BarangaySettings.updateOne(
    { key: 'barangay' },
    { $setOnInsert: {
      key: 'barangay',
      barangayName: process.env.BARANGAY_NAME || 'Barangay Benjamin Tirona',
      city: process.env.BARANGAY_CITY || 'General Mariano Alvarez',
      province: process.env.BARANGAY_PROVINCE || 'Cavite',
      logoUrl: process.env.BARANGAY_LOGO_URL || '',
      punongBarangayName: process.env.PUNONG_BARANGAY_NAME || '',
      secretaryName: process.env.BARANGAY_SECRETARY_NAME || '',
      authorizedSignatoryName: process.env.AUTHORIZED_SIGNATORY_NAME || '',
      authorizedSignatoryPosition: process.env.AUTHORIZED_SIGNATORY_POSITION || '',
      certificateStatuses: (process.env.EBC_CERTIFICATE_PRINT_STATUSES || 'Ready for pickup,Released').split(',').map((item) => item.trim()),
      seededByMigration: true,
    } },
    { upsert: true },
  );
  for (const [documentType, templateText] of Object.entries(templates)) {
    await DocumentTemplate.updateOne(
      { documentType },
      { $setOnInsert: { documentType, templateText, seededByMigration: true } },
      { upsert: true },
    );
  }
  await require('mongoose').disconnect();
}

async function down() {
  await connectDatabase();
  await DocumentTemplate.deleteMany({ seededByMigration: true });
  await BarangaySettings.deleteOne({ key: 'barangay', seededByMigration: true });
  await require('mongoose').disconnect();
}

const operation = process.argv[2] || 'up';
const run = operation === 'down' ? down : operation === 'up' ? up : null;
if (!run) throw new Error('Use "up" or "down".');

run().catch(async (error) => {
  console.error(`Document request migration ${operation} failed:`, error.message);
  try { await require('mongoose').disconnect(); } catch (_) {}
  process.exit(1);
});
