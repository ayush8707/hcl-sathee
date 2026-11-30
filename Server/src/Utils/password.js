const { compareInPool, hashInPool } = require("./passwordPool");

// bcrypt cost. 10 is the usual recommended minimum and ~4x faster to check
// than the 12 used before, which matters when 200 people log in at once.
// Older cost-12 hashes still work and are upgraded at the next login.
const SALT_ROUNDS = 10;
const isBcryptHash = (value) =>
  typeof value === "string" && /^\$2[aby]\$\d{2}\$/.test(value);
const costOf = (hash) => Number(String(hash).slice(4, 6));

// Both run in worker threads (see passwordPool) so logins never freeze the
// rest of the server.
const hashPassword = (plainPassword) => hashInPool(String(plainPassword), SALT_ROUNDS);

const verifyPassword = async (plainPassword, storedPassword) => {
  const stored = storedPassword == null ? "" : String(storedPassword);
  if (!stored) return { valid: false, needsRehash: false };
  if (isBcryptHash(stored)) {
    const valid = await compareInPool(String(plainPassword), stored);
    return { valid, needsRehash: valid && costOf(stored) !== SALT_ROUNDS };
  }
  return { valid: false, needsRehash: false };
};

const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 8 characters and include uppercase, lowercase, number, and special character.";

const validatePasswordPolicy = (plainPassword) => {
  const password = String(plainPassword || "");
  if (password.length < 8) {
    return { valid: false, message: PASSWORD_POLICY_MESSAGE };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: PASSWORD_POLICY_MESSAGE };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: PASSWORD_POLICY_MESSAGE };
  }
  if (!/\d/.test(password)) {
    return { valid: false, message: PASSWORD_POLICY_MESSAGE };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, message: PASSWORD_POLICY_MESSAGE };
  }
  return { valid: true, message: "" };
};

module.exports = {
  hashPassword,
  verifyPassword,
  isBcryptHash,
  validatePasswordPolicy,
  PASSWORD_POLICY_MESSAGE,
};
