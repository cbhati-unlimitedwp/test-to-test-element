const crypto = require("crypto");

function createElementId(value) {
  return crypto.createHash("sha1").update(String(value)).digest("hex").slice(0, 16);
}

module.exports = {
  createElementId,
};
