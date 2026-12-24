const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");

const User = require("../src/models/User");
const Incident = require("../src/models/Incident");
const IncidentEvent = require("../src/models/IncidentEvent");

function validIncident(overrides = {}) {
  return new Incident({
    title: "API unavailable",
    description: "Requests to the API are failing.",
    service: "Public API",
    severity: "SEV2",
    creator: new mongoose.Types.ObjectId(),
    assignee: new mongoose.Types.ObjectId(),
    ...overrides,
  });
}

function validCommentEvent(comment = "Investigating the alert.") {
  return new IncidentEvent({
    incident: new mongoose.Types.ObjectId(),
    actor: new mongoose.Types.ObjectId(),
    type: "comment",
    comment,
  });
}

function validStatusEvent(overrides = {}) {
  return new IncidentEvent({
    incident: new mongoose.Types.ObjectId(),
    actor: new mongoose.Types.ObjectId(),
    type: "status",
    previousStatus: "Open",
    newStatus: "Investigating",
    ...overrides,
  });
}

test("valid user passes validation", () => {
  const user = new User({
    name: "Avery Engineer",
    email: "avery@example.com",
    passwordHash: "hashed-password",
  });

  assert.equal(user.validateSync(), undefined);
});

test("invalid user email is rejected", () => {
  const user = new User({
    name: "Avery Engineer",
    email: "not-an-email",
    passwordHash: "hashed-password",
  });

  assert.ok(user.validateSync()?.errors.email);
});

test("missing user passwordHash is rejected", () => {
  const user = new User({
    name: "Avery Engineer",
    email: "avery@example.com",
  });

  assert.ok(user.validateSync()?.errors.passwordHash);
});

test("user role outside engineer and admin is rejected", () => {
  const user = new User({
    name: "Avery Engineer",
    email: "avery@example.com",
    passwordHash: "hashed-password",
    role: "manager",
  });

  assert.ok(user.validateSync()?.errors.role);
});

test("valid incident passes validation", () => {
  assert.equal(validIncident().validateSync(), undefined);
});

test("incident with invalid severity is rejected", () => {
  const incident = validIncident({ severity: "SEV0" });

  assert.ok(incident.validateSync()?.errors.severity);
});

test("incident with invalid status is rejected", () => {
  const incident = validIncident({ status: "Assigned" });

  assert.ok(incident.validateSync()?.errors.status);
});

test("incident without a creator is rejected", () => {
  const incident = validIncident({ creator: undefined });

  assert.ok(incident.validateSync()?.errors.creator);
});

test("incident title longer than the maximum is rejected", () => {
  const incident = validIncident({ title: "T".repeat(201) });

  assert.ok(incident.validateSync()?.errors.title);
});

test("valid comment event passes validation", () => {
  assert.equal(validCommentEvent().validateSync(), undefined);
});

test("empty or whitespace-only comment event text is rejected", () => {
  assert.ok(validCommentEvent("").validateSync()?.errors.comment);
  assert.ok(validCommentEvent("   ").validateSync()?.errors.comment);
});

test("valid status-change event passes validation", () => {
  assert.equal(validStatusEvent().validateSync(), undefined);
});

test("status event requires both previousStatus and newStatus", () => {
  const missingPrevious = validStatusEvent({ previousStatus: undefined });
  const missingNew = validStatusEvent({ newStatus: undefined });

  assert.ok(missingPrevious.validateSync()?.errors.previousStatus);
  assert.ok(missingNew.validateSync()?.errors.newStatus);
});

test("status event rejects identical previous and new statuses", () => {
  const event = validStatusEvent({ newStatus: "Open" });

  assert.ok(event.validateSync()?.errors.newStatus);
});

test("status event rejects an invalid status value", () => {
  const invalidPrevious = validStatusEvent({ previousStatus: "Assigned" });
  const invalidNew = validStatusEvent({ newStatus: "Assigned" });

  assert.ok(invalidPrevious.validateSync()?.errors.previousStatus);
  assert.ok(invalidNew.validateSync()?.errors.newStatus);
});
