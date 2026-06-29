const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeWordPressMode,
  mergeReplaceSectionIntoExistingPage,
} = require("../../src/services/wordpressService");
const { createElementId } = require("../../src/utils/elementId");

test("normalizeWordPressMode defaults to create", () => {
  assert.equal(normalizeWordPressMode(), "create");
  assert.equal(normalizeWordPressMode("update"), "update");
  assert.equal(normalizeWordPressMode("replace_section"), "replace_section");
});

test("mergeReplaceSectionIntoExistingPage replaces matching top-level section", async () => {
  const sourceNodeId = "12:34";
  const targetId = createElementId(sourceNodeId);
  const existingContent = [
    { id: targetId, elType: "container", elements: [] },
    { id: "other", elType: "container", elements: [] },
  ];
  const newSection = { id: targetId, elType: "container", elements: [{ id: "child" }] };

  const config = {
    siteUrl: "https://example.test",
    username: "u",
    applicationPassword: "p",
    replaceSectionSourceNodeId: sourceNodeId,
    pageId: 99,
  };

  const axios = require("axios");
  const originalGet = axios.get;
  axios.get = async () => ({ data: { content: existingContent } });

  try {
    const merged = await mergeReplaceSectionIntoExistingPage(
      { content: [newSection] },
      config,
    );
    assert.equal(merged.content.length, 2);
    assert.equal(merged.content[0].id, targetId);
    assert.equal(merged.content[0].elements.length, 1);
  } finally {
    axios.get = originalGet;
  }
});
