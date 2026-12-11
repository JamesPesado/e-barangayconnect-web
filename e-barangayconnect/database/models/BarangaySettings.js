const mongoose = require('mongoose');

const barangaySettingsSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'barangay' },
  barangayName: { type: String, trim: true, maxlength: 160, default: '' },
  city: { type: String, trim: true, maxlength: 120, default: '' },
  province: { type: String, trim: true, maxlength: 120, default: '' },
  logoUrl: { type: String, trim: true, maxlength: 500, default: '' },
  punongBarangayName: { type: String, trim: true, maxlength: 120, default: '' },
  authorizedSignatoryName: { type: String, trim: true, maxlength: 120, default: '' },
  authorizedSignatoryPosition: { type: String, trim: true, maxlength: 120, default: '' },
  secretaryName: { type: String, trim: true, maxlength: 120, default: '' },
  certificateStatuses: { type: [String], default: ['Ready for Release', 'Released'] },
  seededByMigration: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.models.BarangaySettings || mongoose.model('BarangaySettings', barangaySettingsSchema);
