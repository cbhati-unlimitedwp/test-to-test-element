const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const convertRoutes = require("./src/routes/convertRoutes");
const acceptanceRoutes = require("./src/routes/acceptanceRoutes");

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;
// Full export + hybrid fallback PNGs (full + bg-only) can exceed 50 MB on wide frames.
const jsonBodyLimit = process.env.FIGMA_CONVERT_BODY_LIMIT || "200mb";
const allowedOrigins = buildAllowedOrigins();

const corsOptions = {
  origin(origin, callback) {
    if (isAllowedOrigin(origin, allowedOrigins)) {
      return callback(null, true);
    }
    return callback(new Error("CORS origin not allowed."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-API-Key", "X-Requested-With"],
  credentials: false,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json({ limit: jsonBodyLimit }));

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    auth: {
      apiKeyRequired: Boolean(String(process.env.FIGMA_API_KEY || "").trim()),
    },
  });
});

app.use("/", convertRoutes);
app.use("/", acceptanceRoutes);

app.use((err, req, res, next) => {
  if (err && err.message === "CORS origin not allowed.") {
    return res.status(403).json({
      success: false,
      error:
        "Request blocked by CORS policy. Add the origin to FIGMA_CONVERT_ALLOWED_ORIGINS if this client should be trusted.",
    });
  }
  if (err && (err.type === "entity.too.large" || err.status === 413 || err.name === "PayloadTooLargeError")) {
    return res.status(413).json({
      success: false,
      error: `Request body too large. Increase FIGMA_CONVERT_BODY_LIMIT (current ${jsonBodyLimit}) or export a smaller selection / enable Fast mode for a smoke test.`,
    });
  }
  return next(err);
});

app.listen(port, () => {
  console.log(`Server listening on port ${port} (JSON body limit: ${jsonBodyLimit})`);
});

function buildAllowedOrigins() {
  const configured = String(process.env.FIGMA_CONVERT_ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    return configured;
  }

  return [
    "https://www.figma.com",
    "https://figma.com",
    "http://localhost",
    "http://127.0.0.1",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ];
}

function isAllowedOrigin(origin, allowlist) {
  if (!origin) {
    return true;
  }

  // Figma desktop / web plugins run in a sandboxed iframe and send the literal
  // string "null" as the Origin header. Treat it as trusted because plugin
  // requests are authenticated via API key (when FIGMA_API_KEY is set) and
  // payload validation middleware.
  if (origin === "null") {
    return true;
  }

  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    const normalizedOrigin = parsed.origin.toLowerCase();
    const isLocalHost =
      hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".test");
    const isFigmaHost =
      hostname === "figma.com" || hostname.endsWith(".figma.com");

    if (isLocalHost || isFigmaHost) {
      return true;
    }

    return allowlist.some((entry) => {
      const normalizedEntry = entry.toLowerCase();
      if (normalizedEntry === normalizedOrigin) {
        return true;
      }
      return normalizedEntry === `${parsed.protocol}//${hostname}`;
    });
  } catch {
    return false;
  }
}
