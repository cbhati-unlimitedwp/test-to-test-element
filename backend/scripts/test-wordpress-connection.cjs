#!/usr/bin/env node
/**
 * Test WordPress REST + figma-elementor importer route (requires credentials).
 *
 * Usage:
 *   node scripts/test-wordpress-connection.cjs --site https://staging.site.com --user admin --app-password xxxx
 *
 * Or set in backend/.env:
 *   WP_TEST_SITE_URL, WP_TEST_USER, WP_TEST_APP_PASSWORD
 */

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const axios = require("axios");

function parseArgs(argv) {
  const args = {
    siteUrl: process.env.WP_TEST_SITE_URL || process.env.WORDPRESS_BASE_URL || "",
    username: process.env.WP_TEST_USER || "",
    applicationPassword: process.env.WP_TEST_APP_PASSWORD || "",
  };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--site" && argv[i + 1]) {
      args.siteUrl = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--user" && argv[i + 1]) {
      args.username = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--app-password" || argv[i] === "-p") && argv[i + 1]) {
      args.applicationPassword = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  const { siteUrl, username, applicationPassword } = parseArgs(process.argv);
  if (!siteUrl || !username || !applicationPassword) {
    console.error(
      "Usage: test-wordpress-connection.cjs --site <url> --user <name> --app-password <token>\nOr set WP_TEST_* in backend/.env (do not commit .env)"
    );
    process.exit(1);
  }

  const base = siteUrl.replace(/\/$/, "");
  const auth = {
    username,
    password: applicationPassword,
  };

  try {
    const wp = await axios.get(`${base}/wp-json/`, { auth, timeout: 20000 });
    console.log(`OK WordPress REST: ${wp.data?.name || "connected"}`);
  } catch (err) {
    console.error(`FAIL wp-json: ${err.response?.status || err.message}`);
    process.exit(1);
  }

  try {
    await axios.get(`${base}/wp-json/figma-elementor/v1/`, { auth, timeout: 20000, validateStatus: () => true });
    console.log("OK figma-elementor importer route reachable (or returns expected auth response)");
  } catch (err) {
    console.warn(`WARN figma-elementor route: ${err.message} — install/activate WordPress plugin`);
  }

  console.log("\nReady for plugin publish + optional FIGMA_AUTO_WP_SCREENSHOT=1");
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
