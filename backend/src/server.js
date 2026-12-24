const path = require("node:path");

require("dotenv").config({
  path: path.resolve(__dirname, "..", ".env"),
});

const app = require("./app");
const connectDB = require("./config/db");

const port = process.env.PORT || 5000;

async function startServer() {
  await connectDB();

  app.listen(port, () => {
    console.log(`IncidentDesk backend listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start IncidentDesk backend:", error.message);
  process.exit(1);
});
