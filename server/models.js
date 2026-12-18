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

// Task 2 models. Dates use the festival clock.

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 },
});

// Lock used to make simultaneous Task 2 requests safe.
const globalLockSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  owner: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});

const teamSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
  eventCode: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  locked: { type: Boolean, default: false },
  activeEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'Entry', default: null },
  createdAt: { type: Date, required: true },
});
teamSchema.index({ event: 1, members: 1 }, { unique: true });
teamSchema.index({ members: 1, eventCode: 1 });

const invitationSchema = new mongoose.Schema({
  seq: { type: Number, required: true, unique: true },
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
  eventCode: { type: String, required: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  teamName: { type: String, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined', 'revoked', 'expired'],
    default: 'pending',
    required: true,
  },
  createdAt: { type: Date, required: true },
  outcomeAt: { type: Date, default: null },
});
invitationSchema.index(
  { team: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
invitationSchema.index({ recipient: 1, seq: -1 });
invitationSchema.index({ sender: 1, seq: -1 });
invitationSchema.index({ event: 1, status: 1 });

const rosterMemberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    division: { type: String, enum: ['A', 'B', 'C', null], default: null },
  },
  { _id: false }
);

const entrySchema = new mongoose.Schema({
  seq: { type: Number, required: true, unique: true },
  idempotencyKey: { type: String, unique: true, sparse: true },
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
  eventCode: { type: String, required: true },
  format: { type: String, enum: ['Workshop', 'Competition'], required: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  teamName: { type: String, default: null },
  entrant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  captain: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  roster: { type: [rosterMemberSchema], required: true },
  rosterIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  division: { type: String, enum: ['A', 'B', 'C'], required: true },
  status: {
    type: String,
    enum: ['confirmed', 'waiting', 'declined', 'withdrawn', 'expired'],
    required: true,
  },
  submittedAt: { type: Date, required: true },
  confirmedAt: { type: Date, default: null },
  declinedReason: { type: String, default: null },
  withdrawnAt: { type: Date, default: null },
  withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  withdrawalReason: { type: String, default: null },
  expiredAt: { type: Date, default: null },
});
entrySchema.index(
  { event: 1, rosterIds: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['confirmed', 'waiting'] } } }
);
entrySchema.index({ event: 1, status: 1, seq: 1 });
entrySchema.index({ rosterIds: 1, seq: -1 });
entrySchema.index({ rosterIds: 1, status: 1 });

const noticeSchema = new mongoose.Schema({
  seq: { type: Number, required: true, unique: true },
  dedupeKey: { type: String, required: true, unique: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: [
      'invitation',
      'invitation_revoked',
      'invitation_accepted',
      'invitation_declined',
      'entry_confirmed',
      'entry_waiting',
      'entry_declined',
      'entry_promoted',
      'entry_withdrawn',
      'entry_expired',
    ],
    required: true,
  },
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', default: null },
  eventCode: { type: String, required: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  teamName: { type: String, default: null },
  entry: { type: mongoose.Schema.Types.ObjectId, ref: 'Entry', default: null },
  entrySeq: { type: Number, default: null },
  invitation: { type: mongoose.Schema.Types.ObjectId, ref: 'Invitation', default: null },
  message: { type: String, required: true },
  reason: { type: String, default: null },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, required: true },
});
noticeSchema.index({ recipient: 1, seq: -1 });
noticeSchema.index({ recipient: 1, isRead: 1 });

export const User = mongoose.model('User', userSchema);
export const Festival = mongoose.model('Festival', festivalSchema);
export const Event = mongoose.model('Event', eventSchema);
export const Counter = mongoose.model('Counter', counterSchema);
export const GlobalLock = mongoose.model('GlobalLock', globalLockSchema);
export const Team = mongoose.model('Team', teamSchema);
export const Invitation = mongoose.model('Invitation', invitationSchema);
export const Entry = mongoose.model('Entry', entrySchema);
export const Notice = mongoose.model('Notice', noticeSchema);
