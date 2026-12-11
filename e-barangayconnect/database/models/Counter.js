const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, required: true, default: 0 },
}, { timestamps: false });

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

async function getNextSequence(counterName) {
  const counter = await Counter.findOneAndUpdate(
    { _id: counterName },
    { $inc: { sequence: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  ).lean();
  return counter.sequence;
}

module.exports = { Counter, getNextSequence };
