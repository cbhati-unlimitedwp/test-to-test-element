const express = require("express");
const { getAcceptanceStatus } = require("../services/acceptanceStatus");

const router = express.Router();

router.get("/acceptance/status", (req, res) => {
  res.json(getAcceptanceStatus());
});

module.exports = router;
