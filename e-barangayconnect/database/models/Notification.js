const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  type: { type: String, required: true, enum: ['resident', 'document', 'ambulance', 'report', 'booking'] },
  priority: { type: String, enum: ['normal', 'high'], default: 'normal' },
  link: { type: String, required: true, trim: true, maxlength: 500 },
  relatedModel: { type: String, enum: ['Resident', 'DocumentRequest', 'Ambulance', 'Report', 'Booking'] },
  relatedId: { type: mongoose.Schema.Types.ObjectId, default: null },
  recipientResident: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', default: null },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: false });

notificationSchema.index({ isRead: 1, createdAt: -1 });

const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

module.exports = Notification;
