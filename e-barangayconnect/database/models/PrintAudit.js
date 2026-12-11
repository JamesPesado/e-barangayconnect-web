const mongoose = require('mongoose');

const printAuditSchema = new mongoose.Schema({
  documentRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'DocumentRequest', required: true },
  referenceNo: { type: String, required: true, trim: true },
  documentType: { type: String, required: true, trim: true },
  mode: { type: String, enum: ['summary', 'certificate'], required: true },
  printedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', required: true },
  printedAt: { type: Date, default: Date.now },
}, { timestamps: false });

printAuditSchema.index({ documentRequest: 1, printedAt: -1 });

const PrintAudit = mongoose.models.PrintAudit || mongoose.model('PrintAudit', printAuditSchema);

module.exports = PrintAudit;
