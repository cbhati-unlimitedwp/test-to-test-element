const express = require("express");
const { convertDesign } = require("../controllers/convertController");
const { requireApiKey } = require("../middleware/requireApiKey");
const { validateConvertRequest } = require("../middleware/validateConvertRequest");

const router = express.Router();

router.post("/convert", requireApiKey(), validateConvertRequest(), convertDesign);

module.exports = router;
