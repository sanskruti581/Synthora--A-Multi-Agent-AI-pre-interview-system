import mongoose from 'mongoose';

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn('[db] MONGODB_URI not set — skipping MongoDB connection');
    return;
  }
  try {
    await mongoose.connect(uri);
    console.log('[db] MongoDB connected');
  } catch (error) {
    console.error('[db] MongoDB connection failed:', error.message);
    process.exit(1);
  }
}
