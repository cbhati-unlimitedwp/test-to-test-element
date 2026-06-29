#!/usr/bin/env node
/**
 * Train k-NN strategy classifier from backend/dataset/* and test fixtures.
 *
 * Usage:
 *   node scripts/train-classifier.cjs
 *   node scripts/train-classifier.cjs --no-fixtures
 */

const { trainAndSaveStrategyClassifier } = require("../src/planner/trainStrategyClassifier");

function parseArgs(argv) {
  return {
    includeFixtures: !argv.includes("--no-fixtures"),
  };
}

const options = parseArgs(process.argv);

try {
  const result = trainAndSaveStrategyClassifier({
    includeFixtures: options.includeFixtures,
  });
  console.log(
    JSON.stringify(
      {
        savedPath: result.savedPath,
        exampleCount: result.exampleCount,
        datasetSlugs: result.datasetSlugs,
        fixtureBootstrap: result.fixtureBootstrap,
        k: result.model.k,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
