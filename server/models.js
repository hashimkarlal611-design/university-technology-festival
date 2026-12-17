import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'organizer', 'judge', 'participant'], required: true },
    university: { type: String, trim: true },
    division: { type: String, enum: ['A', 'B', 'C', null], default: null },
  },
  { timestamps: true }
);

const festivalSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  profileId: { type: String, default: 'P22' },
  title: { type: String, required: true, trim: true },
  firstDate: { type: String, required: true }, // YYYY-MM-DD
  clock: { type: Date, required: true },
  locked: { type: Boolean, default: false }, // set permanently on first publication
});

const eventSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, immutable: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    format: { type: String, enum: ['Workshop', 'Competition'], required: true },
    capacity: { type: Number, required: true, min: 1, max: 26 },
    fee: { type: Number, required: true, min: 0, max: 5500 },
    opensAt: { type: Date, required: true },
    closesAt: { type: Date, required: true },
    published: { type: Boolean, default: false },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
export const Festival = mongoose.model('Festival', festivalSchema);
export const Event = mongoose.model('Event', eventSchema);
