const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const config = require("./config/env");
const authRoutes = require("./routes/authRoutes");
const incidentRoutes = require("./routes/incidentRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const { csrfProtection } = require("./middleware/csrf");

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || origin === config.clientUrl) {
        callback(null, true);
        return;
      }

      const error = new Error("Origin is not allowed by CORS.");
      error.status = 403;
      error.code = "CORS_ORIGIN_NOT_ALLOWED";
      callback(error);
    },
    credentials: true,
  }),
);
app.use(csrfProtection);
app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/incidents", incidentRoutes);
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON.",
      },
    });
  }

  if (error.code === "CORS_ORIGIN_NOT_ALLOWED") {
    return res.status(error.status || 403).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  return next(error);
});

module.exports = app;
