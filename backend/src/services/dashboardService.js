const Incident = require("../models/Incident");

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4"];

async function getDashboardSummary(options = {}) {
  const IncidentModel = options.IncidentModel || Incident;
  const [summary = {}] = await IncidentModel.aggregate([
    {
      $facet: {
        openBySeverity: [
          { $match: { status: { $in: ["Open", "Investigating"] } } },
          { $group: { _id: "$severity", count: { $sum: 1 } } },
        ],
        mttr: [
          {
            $match: {
              createdAt: { $type: "date" },
              resolvedAt: { $type: "date" },
            },
          },
          {
            $group: {
              _id: null,
              averageMilliseconds: {
                $avg: { $subtract: ["$resolvedAt", "$createdAt"] },
              },
            },
          },
        ],
      },
    },
  ]);

  const severityCounts = new Map(
    (summary.openBySeverity || []).map(({ _id, count }) => [_id, count]),
  );
  const averageMilliseconds = summary.mttr?.[0]?.averageMilliseconds;

  return {
    openBySeverity: Object.fromEntries(
      SEVERITIES.map((severity) => [severity, severityCounts.get(severity) || 0]),
    ),
    mttr: {
      value:
        typeof averageMilliseconds === "number"
          ? Math.round((averageMilliseconds / 3600000) * 100) / 100
          : null,
      unit: "hours",
    },
  };
}

module.exports = { getDashboardSummary };
