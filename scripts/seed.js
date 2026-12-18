// Seeds the demo data required for submission:
// a configured festival, two organizers and published events covering both formats and all three states.
// Usage: npm run seed            (refuses if a festival already exists)
//        npm run seed -- --reset (deletes festival, events and non-admin users first)
// Passwords come from environment variables only (never commit them).
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, Festival, Event, Team, Invitation, Entry, Notice, Counter, GlobalLock } from '../server/models.js';
import { fromPkt, validateEventFields, workshopConflict, eventState, toPkt } from '../server/rules.js';

const {
  MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Festival Administrator',
  ORG1_EMAIL = 'organizer1@festival.test', ORG2_EMAIL = 'organizer2@festival.test', SEED_PASSWORD,
} = process.env;

if (!MONGODB_URI || !SEED_PASSWORD || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD and SEED_PASSWORD in .env before seeding.');
  process.exit(1);
}

const FESTIVAL = { title: 'University Technology Festival 2027', firstDate: '2027-01-20' };
const INITIAL_CLOCK = '2026-12-20T09:00';
const FINAL_CLOCK = '2027-01-05T12:00'; // 15 days before the festival

const EVENTS = [
  // [owner, code, title, format, capacity, fee, opensAt, closesAt, description]
  [1, 'AIWS01', 'Introduction to Generative AI', 'Workshop', 26, 1500, '2026-12-21T10:00', '2026-12-28T18:00', 'Hands-on session on prompting, embeddings and building small AI tools.'],
  [1, 'CTF101', 'Capture The Flag', 'Competition', 12, 3000, '2026-12-22T09:00', '2027-01-03T23:00', 'Team security challenge covering web, crypto and forensics puzzles.'],
  [1, 'WEBDEV1', 'Full Stack with MERN', 'Workshop', 20, 2500, '2026-12-30T09:00', '2027-01-10T17:00', 'Build and deploy a MongoDB, Express, React and Node application.'],
  [2, 'ROBO22', 'Robo Race', 'Competition', 10, 5000, '2027-01-02T09:00', '2027-01-12T17:00', 'Teams race autonomous line-following robots on a timed track.'],
  [2, 'DATA7', 'Data Visualization Challenge', 'Competition', 8, 1000, '2027-01-03T09:00', '2027-01-14T23:59', 'Turn an open dataset into the clearest, most insightful dashboard.'],
  [2, 'CLOUD3', 'Cloud Fundamentals', 'Workshop', 25, 1500, '2027-01-07T10:00', '2027-01-15T18:00', 'Core cloud concepts with guided labs on deployment and scaling.'],
  [1, 'HACK48', '48-Hour Hackathon', 'Competition', 15, 4000, '2027-01-08T09:00', '2027-01-18T17:00', 'Build a working prototype that solves a campus problem.'],
  [2, 'UIUX5', 'UI/UX Design Sprint', 'Workshop', 26, 0, '2027-01-09T09:00', '2027-01-19T20:00', 'Rapid design sprint from user research to clickable prototype.'],
];
const DRAFT = [1, 'SEC9', 'Ethical Hacking Basics', 'Workshop', 20, 2000, '2027-01-10T10:00', '2027-01-16T18:00', 'Introductory ethical hacking workshop (draft, visible to owner and admin only).'];

await mongoose.connect(MONGODB_URI);

if (await Festival.exists({})) {
  if (!process.argv.includes('--reset')) {
    console.error('A festival already exists. Re-run with "npm run seed -- --reset" to replace the demo data.');
    process.exit(1);
  }
  await Promise.all([
      Festival.deleteMany({}), Event.deleteMany({}), User.deleteMany({ role: { $ne: 'admin' } }),
      Team.deleteMany({}), Invitation.deleteMany({}), Entry.deleteMany({}), Notice.deleteMany({}),
      Counter.deleteMany({}), GlobalLock.deleteMany({}),
    ]);
}

const hash = await bcrypt.hash(SEED_PASSWORD, 10);
if (!(await User.exists({ role: 'admin' }))) {
  await User.create({ name: ADMIN_NAME, email: ADMIN_EMAIL.trim().toLowerCase(), passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10), role: 'admin' });
}
const org1 = await User.create({ name: 'Ayesha Khan', email: ORG1_EMAIL.toLowerCase(), passwordHash: hash, role: 'organizer' });
const org2 = await User.create({ name: 'Bilal Ahmed', email: ORG2_EMAIL.toLowerCase(), passwordHash: hash, role: 'organizer' });
const owners = { 1: org1, 2: org2 };

const festival = await Festival.create({ ...FESTIVAL, clock: fromPkt(INITIAL_CLOCK) });

const published = [];
for (const [owner, code, title, format, capacity, fee, opensAt, closesAt, description] of [...EVENTS, DRAFT]) {
  const r = validateEventFields({ code, title, description, format, capacity, fee, opensAt, closesAt }, festival);
  if (r.error) throw new Error(`${code}: ${r.error}`);
  const isDraft = code === DRAFT[1];
  if (!isDraft) {
    const conflict = workshopConflict({ ...r.value, published: true }, published);
    if (conflict) throw new Error(`${code}: ${conflict}`);
  }
  const ev = await Event.create({ ...r.value, owner: owners[owner]._id, published: !isDraft });
  if (!isDraft) published.push(ev);
}
festival.locked = true;
festival.clock = fromPkt(FINAL_CLOCK);
await festival.save();

console.log(`Festival "${festival.title}" starting ${festival.firstDate}; clock ${toPkt(festival.clock)} (PKT)`);
for (const e of await Event.find({}).sort({ code: 1 })) console.log(`  ${e.code.padEnd(8)} ${e.format.padEnd(12)} ${eventState(e, festival.clock)}`);
console.log(`Organizers: ${ORG1_EMAIL}, ${ORG2_EMAIL} (password = SEED_PASSWORD)`);
await mongoose.disconnect();
