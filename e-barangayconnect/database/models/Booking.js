const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  resident: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', required: true },
  facility: { type: String, required: true, trim: true, maxlength: 120 },
  date: { type: Date, required: true },
  startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  purpose: { type: String, required: true, trim: true, maxlength: 1000 },
  idAttachment: { type: String, trim: true, maxlength: 500, default: null },
  status: { type: String, enum: ['Pending', 'Confirmed', 'Rejected', 'Cancelled'], default: 'Pending' },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: false });

bookingSchema.index(
  { facility: 1, date: 1, startTime: 1 },
  { unique: true, partialFilterExpression: { status: 'Confirmed' } },
);
bookingSchema.index({ resident: 1, date: 1, status: 1 });

const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);

module.exports = Booking;
