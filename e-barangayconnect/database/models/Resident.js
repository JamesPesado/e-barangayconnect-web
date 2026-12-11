const mongoose = require('mongoose');

const residentSchema = new mongoose.Schema({
  residentId: { type: String, required: true, unique: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  contactNumber: { type: String, required: true, trim: true, maxlength: 40 },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  birthDate: { type: Date },
  sex: { type: String, trim: true, maxlength: 30 },
  civilStatus: { type: String, trim: true, maxlength: 30 },
  validIdUrl: { type: String, trim: true, maxlength: 500 },
  verificationStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending' },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  role: { type: String, enum: ['resident', 'admin'], default: 'resident' },
  registeredAt: { type: Date, default: Date.now },
}, { timestamps: true });

residentSchema.index({ fullName: 'text', email: 1, contactNumber: 1 });
residentSchema.index({ verificationStatus: 1, registeredAt: -1 });

const Resident = mongoose.models.Resident || mongoose.model('Resident', residentSchema);

module.exports = Resident;
