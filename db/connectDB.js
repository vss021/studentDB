import mongoose from "mongoose";

export async function connectDB(env) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.mongoUrl, { dbName: env.dbName, serverSelectionTimeoutMS: 10_000 });
}
