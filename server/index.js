import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { seed } from './seed.js';

const PORT = process.env.PORT || 3000;
let URI = process.env.MONGODB_URI;

// No Atlas connection string yet: start a private MongoDB inside this server and load the
// synthetic data. Fine for the prototype; anything logged is lost when the server restarts.
if (!URI) {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const mem = await MongoMemoryServer.create({ instance: { dbName: 'jet_stock_finder', args: ['--wiredTigerCacheSizeGB', '0.25'] } });
  URI = mem.getUri('jet_stock_finder');
  console.log('MONGODB_URI not set: using a built-in database (resets on restart). Set MONGODB_URI to keep data.');
  const stop = async () => { await mongoose.disconnect().catch(() => {}); await mem.stop(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}

await mongoose.connect(URI, { serverSelectionTimeoutMS: 15000 });
if (await seed()) console.log('Empty database: loaded the 84 synthetic movements and default settings.');

createApp().listen(PORT, () => console.log(`JET Stock Finder running on port ${PORT}`));
