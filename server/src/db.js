import dns from 'node:dns';
import mongoose from 'mongoose';
import { config } from './config.js';

// some networks break SRV lookups for mongodb+srv
dns.setServers(['8.8.8.8', '1.1.1.1']);
dns.setDefaultResultOrder('ipv4first');

export async function connectDb(retries = 5) {
  mongoose.set('strictQuery', true);

  let lastErr;
  for (let i = 1; i <= retries; i += 1) {
    try {
      await mongoose.connect(config.mongoUri, {
        serverSelectionTimeoutMS: 15000,
      });
      console.log('mongo connected');
      return;
    } catch (err) {
      lastErr = err;
      console.error(`mongo connect failed (${i}/${retries}):`, err.message);
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 2000 * i));
      }
    }
  }

  console.error('Check MONGO_URI in server/.env (Atlas URI works best)');
  throw lastErr;
}

mongoose.connection.on('error', (err) => {
  console.error('mongo runtime error:', err.message);
});
