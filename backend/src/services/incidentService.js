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
  validateCreateIncident,
  serializeIncident,
  IncidentValidationError,
  InvalidAssigneeIdError,
  AssigneeNotFoundError,
  AssigneeNotEngineerError,
};
