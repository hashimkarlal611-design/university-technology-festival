import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from './app.js';
import { User } from './models.js';

const { MONGODB_URI, PORT = 5000, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Festival Administrator' } = process.env;

if (!MONGODB_URI) {
  console.error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) console.warn('Warning: JWT_SECRET is not set; using an insecure development secret.');

await mongoose.connect(MONGODB_URI);

// Create the administrator account on first start (credentials come from environment variables only)
if (ADMIN_EMAIL && ADMIN_PASSWORD && !(await User.exists({ role: 'admin' }))) {
  await User.create({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
    role: 'admin',
  });
  console.log(`Administrator account created for ${ADMIN_EMAIL}`);
}

createApp().listen(PORT, () => console.log(`Festival server listening on port ${PORT}`));
