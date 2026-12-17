import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from './server/app.js';
import { User } from './server/models.js';

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in the Vercel environment.');
}

let connectionPromise;
let adminPromise;

async function connectDB() {
  if (mongoose.connection.readyState !== 1) {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured.');

    if (!connectionPromise) {
      connectionPromise = mongoose.connect(process.env.MONGODB_URI)
        .catch((err) => {
          connectionPromise = null;
          throw err;
        });
    }

    await connectionPromise;
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    if (!adminPromise) {
      adminPromise = (async () => {
        if (!(await User.exists({ role: 'admin' }))) {
          await User.create({
            name: process.env.ADMIN_NAME || 'Festival Administrator',
            email: process.env.ADMIN_EMAIL.trim().toLowerCase(),
            passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10),
            role: 'admin',
          });
        }
      })().catch((err) => {
        adminPromise = null;
        throw err;
      });
    }

    await adminPromise;
  }
}

const app = express();
app.use(createApp({
  before: async (_req, res, next) => {
    try {
      await connectDB();
      next();
    } catch (err) {
      console.error(err);
      res.status(503).json({ error: 'Database connection failed.' });
    }
  },
}));
export default app;
