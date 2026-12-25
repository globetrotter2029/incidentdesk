const express = require("express");
const { rateLimit } = require("express-rate-limit");
const authController = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");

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

router.post("/register", authController.register);
router.post(
  "/login",
  createLoginRateLimiter(),
  authController.login,
);
router.post("/logout", authenticate(), authController.logout);
router.get("/me", authenticate(), authController.me);

module.exports = router;
module.exports.createLoginRateLimiter = createLoginRateLimiter;
