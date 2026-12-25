const config = require("./config/env");
const app = require("./app");
const connectDB = require("./config/db");

async function startServer() {
  await connectDB(config.mongoUri);

  app.listen(config.port, () => {
    console.log(`IncidentDesk backend listening on port ${config.port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start IncidentDesk backend:", error.message);
  process.exit(1);
});
