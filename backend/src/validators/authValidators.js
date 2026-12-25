const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateRegistration(input = {}) {
  const registrationInput =
    input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const name =
    typeof registrationInput.name === "string"
      ? registrationInput.name.trim()
      : "";
  const email =
    typeof registrationInput.email === "string"
      ? registrationInput.email.trim().toLowerCase()
      : "";
  const password =
    typeof registrationInput.password === "string"
      ? registrationInput.password
      : "";
  const errors = {};

  if (!name) {
    errors.name = "Name is required.";
  } else if (name.length < 2 || name.length > 50) {
    errors.name = "Name must be between 2 and 50 characters.";
  }

  if (!email) {
    errors.email = "Email is required.";
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = "Email must be a valid email address.";
  }

  if (!password) {
    errors.password = "Password is required.";
  } else if (password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    value: {
      name,
      email,
      password,
    },
  };
}

module.exports = {
  validateRegistration,
};
