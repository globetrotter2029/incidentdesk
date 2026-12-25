const express = require("express");
const { rateLimit } = require("express-rate-limit");
const authController = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");
const { csrfProtection } = require("../middleware/csrf");

function createLoginRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    limit: options.limit || 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler(req, res) {
      return res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many login attempts. Please try again later.",
        },
      });
    },
  });
}

const router = express.Router();

router.get("/csrf", authController.csrf);
router.post("/register", csrfProtection, authController.register);
router.post(
  "/login",
  csrfProtection,
  createLoginRateLimiter(),
  authController.login,
);
router.post(
  "/logout",
  csrfProtection,
  authenticate(),
  authController.logout,
);
router.get("/me", authenticate(), authController.me);

module.exports = router;
module.exports.createLoginRateLimiter = createLoginRateLimiter;
