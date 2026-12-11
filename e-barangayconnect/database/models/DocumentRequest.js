const mongoose = require('mongoose');

const statusHistorySchema = new mongoose.Schema({
  status: { type: String, required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  note: { type: String, trim: true, maxlength: 2000, default: '' },
  changedAt: { type: Date, default: Date.now },
}, { _id: false });

const documentRequestSchema = new mongoose.Schema({
  referenceNo: { type: String, required: true, unique: true },
  resident: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', required: true },
  documentType: {
    type: String,
    required: true,
    enum: [
      'Barangay Clearance',
      'Indigency Certificate',
      'Business Clearance',
      'Solo Parent Certificate',
      'Good Moral Certificate',
      'Certificate of Residency',
    ],
  },
  purpose: { type: String, required: true, trim: true, maxlength: 1000 },
  idAttachment: { type: String, trim: true, maxlength: 500, default: null },
  applicantDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
  documentDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
  fee: { type: Number, min: 0, default: null },
  orNumber: { type: String, trim: true, maxlength: 80, default: '' },
  status: {
    type: String,
    enum: ['Pending', 'Processing', 'Ready for Release', 'Released', 'Rejected', 'Under review', 'Ready for pickup'],
    default: 'Pending',
  },
  statusHistory: { type: [statusHistorySchema], default: [] },
  rejectionReason: { type: String, trim: true, maxlength: 2000, default: '' },
  releasedAt: { type: Date, default: null },
  releasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  idVerifiedAt: { type: Date, default: null },
  idVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  submittedAt: { type: Date, default: Date.now },
}, { timestamps: true });

documentRequestSchema.virtual('waitingDays').get(function waitingDays() {
  if (!['Pending', 'Processing', 'Under review'].includes(this.status)) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(this.submittedAt).getTime()) / 86400000));
});

documentRequestSchema.set('toJSON', { virtuals: true });
documentRequestSchema.index({ resident: 1, status: 1, submittedAt: -1 });

const DocumentRequest = mongoose.models.DocumentRequest || mongoose.model('DocumentRequest', documentRequestSchema);

module.exports = DocumentRequest;
