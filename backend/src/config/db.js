const mongoose = require("mongoose");

async function connectDB(mongoUri) {
  if (!mongoUri) {
    throw new Error("MONGODB_URI must be provided to connect to MongoDB.");
  }

  await mongoose.connect(mongoUri);

  console.log("MongoDB connected successfully");
}

module.exports = connectDB;