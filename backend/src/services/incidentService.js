const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const User = require("../models/User");
const { serializePublicUser } = require("./authService");

class IncidentValidationError extends Error {
  constructor(errors) {
    super("Incident data is invalid.");
    this.name = "IncidentValidationError";
    this.code = "VALIDATION_ERROR";
    this.statusCode = 422;
    this.errors = errors;
  }
}

class InvalidAssigneeIdError extends Error {
  constructor() {
    super("Assignee must be a valid MongoDB ObjectId.");
    this.name = "InvalidAssigneeIdError";
    this.code = "INVALID_ID";
    this.statusCode = 400;
  }
}

class AssigneeNotFoundError extends Error {
  constructor() {
    super("The assignee was not found.");
    this.name = "AssigneeNotFoundError";
    this.code = "ASSIGNEE_NOT_FOUND";
    this.statusCode = 404;
  }
}

class AssigneeNotEngineerError extends Error {
  constructor() {
    super("The assignee must be an engineer.");
    this.name = "AssigneeNotEngineerError";
    this.code = "ASSIGNEE_NOT_ENGINEER";
    this.statusCode = 422;
  }
}

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4"];
const FORBIDDEN_FIELDS = [
  "status",
  "creator",
  "rootCause",
  "fix",
  "prevention",
  "resolvedAt",
  "closedAt",
];
const ALLOWED_FIELDS = [
  "title",
  "description",
  "service",
  "severity",
  "assignee",
];
const STATUSES = ["Open", "Investigating", "Resolved", "Closed"];
const SORT_VALUES = [
  "createdAt",
  "-createdAt",
  "updatedAt",
  "-updatedAt",
  "severity",
  "-severity",
];

class IncidentQueryError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = "IncidentQueryError";
    this.code = "VALIDATION_ERROR";
    this.statusCode = 400;
    this.details = details;
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePositiveInteger(value, field, defaultValue, maximum) {
  if (value === undefined) {
    return defaultValue;
  }

  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value)
  ) {
    throw new IncidentQueryError(`${field} must be an integer.`, [
      { field, message: `${field} must be an integer.` },
    ]);
  }

  const parsed = Number(value);

  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    (maximum !== undefined && parsed > maximum)
  ) {
    const message =
      maximum === undefined
        ? `${field} must be at least 1.`
        : `${field} must be between 1 and ${maximum}.`;

    throw new IncidentQueryError(message, [
      { field, message },
    ]);
  }

  return parsed;
}

function buildListSort(sort) {
  switch (sort) {
    case "createdAt":
      return { createdAt: 1, _id: -1 };
    case "-updatedAt":
      return { updatedAt: -1, createdAt: -1, _id: -1 };
    case "updatedAt":
      return { updatedAt: 1, createdAt: -1, _id: -1 };
    case "severity":
      return { severity: 1, createdAt: -1, _id: -1 };
    case "-severity":
      return { severity: -1, createdAt: -1, _id: -1 };
    case "-createdAt":
    default:
      return { createdAt: -1, _id: -1 };
  }
}

function validateListQuery(query = {}) {
  const details = [];
  const filter = {};
  const allowedQueryFields = [
    "search",
    "severity",
    "status",
    "service",
    "assignee",
    "page",
    "limit",
    "sort",
  ];

  for (const field of Object.keys(query)) {
    if (!allowedQueryFields.includes(field)) {
      details.push({
        field,
        message: `${field} is not a supported query parameter.`,
      });
    }
  }

  if (query.search !== undefined) {
    if (typeof query.search !== "string" || query.search.trim() === "") {
      details.push({
        field: "search",
        message: "search must be a non-empty string.",
      });
    } else {
      const search = escapeRegex(query.search.trim());
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }
  }

  if (query.severity !== undefined) {
    if (!SEVERITIES.includes(query.severity)) {
      details.push({
        field: "severity",
        message: "Severity must be SEV1, SEV2, SEV3, or SEV4.",
      });
    } else {
      filter.severity = query.severity;
    }
  }

  if (query.status !== undefined) {
    if (!STATUSES.includes(query.status)) {
      details.push({
        field: "status",
        message: "Status must be Open, Investigating, Resolved, or Closed.",
      });
    } else {
      filter.status = query.status;
    }
  }

  if (query.service !== undefined) {
    if (typeof query.service !== "string" || query.service.trim() === "") {
      details.push({
        field: "service",
        message: "service must be a non-empty string.",
      });
    } else {
      filter.service = query.service.trim();
    }
  }

  if (query.assignee !== undefined) {
    if (query.assignee === "unassigned") {
      filter.assignee = null;
    } else if (
      typeof query.assignee !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(query.assignee)
    ) {
      details.push({
        field: "assignee",
        message: "assignee must be a valid MongoDB ObjectId or unassigned.",
      });
    } else {
      filter.assignee = new mongoose.Types.ObjectId(query.assignee);
    }
  }

  let page;
  let limit;

  try {
    page = parsePositiveInteger(query.page, "page", 1);
  } catch (error) {
    details.push(...error.details);
  }

  try {
    limit = parsePositiveInteger(query.limit, "limit", 20, 100);
  } catch (error) {
    details.push(...error.details);
  }

  const sort = query.sort === undefined ? "-createdAt" : query.sort;

  if (typeof sort !== "string" || !SORT_VALUES.includes(sort)) {
    details.push({
      field: "sort",
      message: "sort is not supported.",
    });
  }

  if (details.length > 0) {
    throw new IncidentQueryError("One or more query parameters are invalid.", details);
  }

  return {
    filter,
    page,
    limit,
    sort: buildListSort(sort),
  };
}

async function executeIncidentQuery(IncidentModel, filter, sort, page, limit) {
  const findResult = IncidentModel.find(filter);

  if (findResult && typeof findResult.populate === "function") {
    findResult.populate("assignee", "name email role");
    findResult.populate("creator", "name email role");
  }

  if (findResult && typeof findResult.sort === "function") {
    findResult.sort(sort);
  }

  if (findResult && typeof findResult.skip === "function") {
    findResult.skip((page - 1) * limit);
  }

  if (findResult && typeof findResult.limit === "function") {
    findResult.limit(limit);
  }

  const incidents = await findResult;

  return Array.isArray(incidents) ? incidents : [];
}

async function listIncidents(query = {}, options = {}) {
  const validated = validateListQuery(query);
  const IncidentModel = options.IncidentModel || Incident;
  const UserModel = options.UserModel || User;

  if (
    validated.filter.assignee &&
    typeof validated.filter.assignee === "object"
  ) {
    const assigneeId = validated.filter.assignee.toString();
    const assigneeUser = await UserModel.findById(assigneeId);

    if (!assigneeUser) {
      throw new AssigneeNotFoundError();
    }

    if (assigneeUser.role !== "engineer") {
      throw new AssigneeNotEngineerError();
    }
  }

  const [incidents, total] = await Promise.all([
    executeIncidentQuery(
      IncidentModel,
      validated.filter,
      validated.sort,
      validated.page,
      validated.limit,
    ),
    typeof IncidentModel.countDocuments === "function"
      ? IncidentModel.countDocuments(validated.filter)
      : Promise.resolve(0),
  ]);

  const serialized = incidents.map((incident) =>
    serializeIncident(
      incident,
      incident.assignee &&
      typeof incident.assignee === "object"
        ? incident.assignee
        : null,
      incident.creator &&
      typeof incident.creator === "object"
        ? incident.creator
        : null,
    ),
  );

  return {
    data: serialized,
    meta: {
      page: validated.page,
      limit: validated.limit,
      total,
      pages: total === 0 ? 0 : Math.ceil(total / validated.limit),
    },
  };
}

function validateCreateIncident(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      isValid: false,
      errors: [
        { field: "body", message: "Request body must be a JSON object." },
      ],
      value: null,
    };
  }

  const errors = [];

  for (const field of FORBIDDEN_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, field)) {
      errors.push({
        field,
        message: `${field} cannot be set during incident creation.`,
      });
    }
  }

  for (const field of Object.keys(input)) {
    if (!ALLOWED_FIELDS.includes(field)) {
      errors.push({
        field,
        message: `${field} is not allowed during incident creation.`,
      });
    }
  }

  const title =
    typeof input.title === "string" ? input.title.trim() : "";
  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  const service =
    typeof input.service === "string" ? input.service.trim() : "";
  const severity =
    typeof input.severity === "string" ? input.severity.trim() : "";

  if (!title) {
    errors.push({ field: "title", message: "Title is required." });
  } else if (title.length > 200) {
    errors.push({
      field: "title",
      message: "Title must not exceed 200 characters.",
    });
  }

  if (!description) {
    errors.push({
      field: "description",
      message: "Description is required.",
    });
  } else if (description.length > 10000) {
    errors.push({
      field: "description",
      message: "Description must not exceed 10000 characters.",
    });
  }

  if (!service) {
    errors.push({ field: "service", message: "Service is required." });
  } else if (service.length > 100) {
    errors.push({
      field: "service",
      message: "Service must not exceed 100 characters.",
    });
  }

  if (!severity) {
    errors.push({ field: "severity", message: "Severity is required." });
  } else if (!SEVERITIES.includes(severity)) {
    errors.push({
      field: "severity",
      message: "Severity must be SEV1, SEV2, SEV3, or SEV4.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    value: {
      title,
      description,
      service,
      severity,
      assignee: input.assignee,
    },
  };
}

function serializeIncident(incident, assigneeUser, creatorUser) {
  const plainIncident =
    typeof incident.toObject === "function"
      ? incident.toObject()
      : { ...incident };

  return {
    id: plainIncident._id ? String(plainIncident._id) : plainIncident.id,
    title: plainIncident.title,
    description: plainIncident.description,
    service: plainIncident.service,
    severity: plainIncident.severity,
    status: plainIncident.status || "Open",
    assignee: assigneeUser ? serializePublicUser(assigneeUser) : null,
    creator: serializePublicUser(creatorUser),
    rootCause: plainIncident.rootCause || "",
    fix: plainIncident.fix || "",
    prevention: plainIncident.prevention || "",
    resolvedAt: plainIncident.resolvedAt || null,
    closedAt: plainIncident.closedAt || null,
    createdAt: plainIncident.createdAt,
    updatedAt: plainIncident.updatedAt,
  };
}

async function createIncident(input, authenticatedUser, options = {}) {
  const validation = validateCreateIncident(input);

  if (!validation.isValid) {
    throw new IncidentValidationError(validation.errors);
  }

  const IncidentModel = options.IncidentModel || Incident;
  const UserModel = options.UserModel || User;
  let assigneeUser = null;
  const assignee = validation.value.assignee;

  if (assignee !== undefined && assignee !== null) {
    if (
      typeof assignee !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(assignee) ||
      !mongoose.Types.ObjectId.isValid(assignee)
    ) {
      throw new InvalidAssigneeIdError();
    }

    assigneeUser = await UserModel.findById(assignee);

    if (!assigneeUser) {
      throw new AssigneeNotFoundError();
    }

    if (assigneeUser.role !== "engineer") {
      throw new AssigneeNotEngineerError();
    }
  }

  const incident = await IncidentModel.create({
    title: validation.value.title,
    description: validation.value.description,
    service: validation.value.service,
    severity: validation.value.severity,
    status: "Open",
    assignee: assigneeUser ? assigneeUser._id || assignee : null,
    creator: authenticatedUser._id || authenticatedUser.id,
  });

  return serializeIncident(incident, assigneeUser, authenticatedUser);
}

module.exports = {
  createIncident,
  listIncidents,
  validateListQuery,
  buildListSort,
  validateCreateIncident,
  serializeIncident,
  IncidentValidationError,
  InvalidAssigneeIdError,
  AssigneeNotFoundError,
  AssigneeNotEngineerError,
  IncidentQueryError,
};
