const mongoose = require('mongoose');

const documentTemplateSchema = new mongoose.Schema({
  documentType: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
  templateText: { type: String, required: true, maxlength: 30000 },
  seededByMigration: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.models.DocumentTemplate || mongoose.model('DocumentTemplate', documentTemplateSchema);
