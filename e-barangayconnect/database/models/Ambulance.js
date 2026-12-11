const mongoose = require('mongoose');

const ambulanceSchema = new mongoose.Schema({
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  requesterName: { type: String, trim: true, maxlength: 120 },
  patientName: { type: String, required: true, trim: true, maxlength: 120 },
  contactNumber: { type: String, required: true, trim: true, maxlength: 40 },
  location: { type: String, required: true, trim: true, maxlength: 300 },
  emergencyType: {
    type: String,
    required: true,
    enum: ['accident_injury', 'difficulty_breathing', 'elderly_pwd', 'fever_illness', 'pregnancy', 'other'],
  },
  description: { type: String, trim: true, maxlength: 2000 },
  idAttachment: { type: String, trim: true, maxlength: 500, default: null },
  status: { type: String, enum: ['Pending', 'Dispatched', 'Completed', 'Cancelled'], default: 'Pending' },
  dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  timeReceived: { type: Date, default: Date.now },
  timeDispatched: { type: Date, default: null },
  timeCompleted: { type: Date, default: null },
  adminNotes: { type: String, trim: true, maxlength: 2000, default: '' },
}, { timestamps: true });

ambulanceSchema.index({ status: 1, timeReceived: -1 });

const Ambulance = mongoose.models.Ambulance || mongoose.model('Ambulance', ambulanceSchema);

module.exports = Ambulance;
