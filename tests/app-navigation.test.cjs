const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");

function navigate(hash, matchHref) {
  const selectors = [];
  const location = { hash, href: "" };
  let keyboard;
  const context = {
    window: { location },
    document: {
      querySelectorAll(selector) {
        selectors.push(selector);
        return matchHref ? [{ getAttribute: () => matchHref }] : [];
      },
    },
    Reveal: {
      addEventListener() {},
      getIndices: () => ({ h: 3, v: 2 }),
      getQueryHash: () => ({}),
      initialize(options) { keyboard = options.keyboard; },
    },
  };
  vm.runInNewContext(source, context);
  keyboard[39]();
  return { location, selectors };
}

test("valid lightbox fragments navigate to the next lightbox hash", () => {
  const result = navigate("#/0/1/0", "#/0/1/1");
  assert.equal(result.location.href, "#/0/1/1");
  assert.equal(result.selectors[0], '.lightbox_image[rel="011"]');
});

test("malformed fragment segments never become CSS selectors", () => {
  for (const hash of ['#/0"/1/0', '#/0/x/0', '#/0/1/1, a[href]']) {
    const result = navigate(hash, "https://example.invalid/redirect");
    assert.equal(result.selectors.length, 0, hash);
    assert.equal(result.location.href, "");
    assert.equal(result.location.hash, "#/4/2");
  }
});

test("a matching lightbox entry cannot redirect to a non-lightbox URL", () => {
  const result = navigate("#/0/1/0", "https://example.invalid/redirect");
  assert.equal(result.location.href, "");
  assert.equal(result.location.hash, "#/4/2");
});
