const mongoose = require('mongoose');

const statusHistorySchema = new mongoose.Schema({
  status: { type: String, required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  note: { type: String, trim: true, maxlength: 2000, default: '' },
  changedAt: { type: Date, default: Date.now },
}, { _id: false });

const reportSchema = new mongoose.Schema({
  referenceNo: { type: String, required: true, unique: true },
  reportType: {
    type: String,
    required: true,
    enum: [
      'Crime / suspicious activity',
      'Damaged road',
      'Flooding / clogged drainage',
      'Fire / hazard',
      'Disturbance',
      'Damaged post / streetlight',
      'Stray animal',
      'Garbage / cleanliness',
      'Other',
    ],
  },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  location: { type: String, required: true, trim: true, maxlength: 300 },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Low' },
  isAnonymous: { type: Boolean, default: true },
  resident: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  photos: [{ type: String, maxlength: 500 }],
  status: { type: String, enum: ['Submitted', 'Under review', 'Responding', 'Resolved', 'Rejected'], default: 'Submitted' },
  statusHistory: { type: [statusHistorySchema], default: [] },
  submittedAt: { type: Date, default: Date.now },
}, { timestamps: true });

reportSchema.index({ reportType: 1, priority: 1, status: 1, submittedAt: -1 });

const Report = mongoose.models.Report || mongoose.model('Report', reportSchema);

module.exports = Report;
