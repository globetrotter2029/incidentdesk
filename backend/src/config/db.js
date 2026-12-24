const mongoose = require("mongoose");

async function connectDB() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI must be set to connect to MongoDB.");
  }

  await mongoose.connect(mongoUri);

  console.log("MongoDB connected successfully");
}

module.exports = connectDB;