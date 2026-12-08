import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { seed } from './seed.js';

const PORT = process.env.PORT || 3000;
const URI = process.env.MONGODB_URI;

if (!URI) {
  console.error('MONGODB_URI is not set. Add your MongoDB Atlas connection string as an environment variable.');
  process.exit(1);
}

await mongoose.connect(URI, { serverSelectionTimeoutMS: 15000 });
if (await seed()) console.log('Empty database: loaded the 84 synthetic movements and default settings.');

createApp().listen(PORT, () => console.log(`JET Stock Finder running on port ${PORT}`));
