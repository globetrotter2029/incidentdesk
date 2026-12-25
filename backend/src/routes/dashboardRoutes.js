const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireRole = require("../middleware/requireRole");
const { getDashboardController } = require("../controllers/dashboardController");

function createDashboardRouter(options = {}) {
  const router = express.Router();

  router.get(
    "/",
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    getDashboardController(options),
  );

  return router;
}

module.exports = createDashboardRouter();
module.exports.createDashboardRouter = createDashboardRouter;
