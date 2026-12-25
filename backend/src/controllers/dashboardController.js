const dashboardService = require("../services/dashboardService");

function getDashboardController(options = {}) {
  return async function getDashboard(req, res) {
    try {
      const summary = await dashboardService.getDashboardSummary(options);
      return res.status(200).json({ data: summary });
    } catch {
      return res.status(500).json({
        error: {
          code: "SERVER_ERROR",
          message: "An unexpected server error occurred.",
        },
      });
    }
  };
}

module.exports = { getDashboardController };
