const test = require("node:test");
const assert = require("node:assert/strict");
const { requireApiKey, extractApiKey } = require("../../src/middleware/requireApiKey");

function mockReq(headers = {}) {
  return { headers };
}

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test("extractApiKey reads X-API-Key and Bearer", () => {
  assert.equal(extractApiKey(mockReq({ "x-api-key": "abc" })), "abc");
  assert.equal(extractApiKey(mockReq({ authorization: "Bearer xyz" })), "xyz");
});

test("requireApiKey rejects missing key when configured", () => {
  const original = process.env.FIGMA_API_KEY;
  process.env.FIGMA_API_KEY = "test-secret";
  try {
    const middleware = requireApiKey();
    const req = mockReq({});
    const res = mockRes();
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  } finally {
    if (original === undefined) delete process.env.FIGMA_API_KEY;
    else process.env.FIGMA_API_KEY = original;
  }
});

test("requireApiKey passes when key matches", () => {
  const original = process.env.FIGMA_API_KEY;
  process.env.FIGMA_API_KEY = "test-secret";
  try {
    const middleware = requireApiKey();
    const req = mockReq({ "x-api-key": "test-secret" });
    const res = mockRes();
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  } finally {
    if (original === undefined) delete process.env.FIGMA_API_KEY;
    else process.env.FIGMA_API_KEY = original;
  }
});

test("requireApiKey skips when env not set", () => {
  const original = process.env.FIGMA_API_KEY;
  delete process.env.FIGMA_API_KEY;
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    const middleware = requireApiKey();
    const req = mockReq({});
    const res = mockRes();
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  } finally {
    if (original === undefined) delete process.env.FIGMA_API_KEY;
    else process.env.FIGMA_API_KEY = original;
    process.env.NODE_ENV = originalNodeEnv;
  }
});
