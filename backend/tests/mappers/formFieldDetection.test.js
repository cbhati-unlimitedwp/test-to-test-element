const test = require("node:test");
const assert = require("node:assert/strict");

const { tryBuildProWidgetSection } = require("../../src/mappers/proWidgetMapper");

function planEntryForm() {
  return {
    widgetPlan: {
      primaryWidget: "form",
      effectiveWidget: "form",
      renderMode: "pro_widget",
      requiresPro: true,
      proEnabled: true,
    },
  };
}

function rect(id, name, width = 320, height = 48, extras = {}) {
  return {
    id,
    name,
    bounds: { width, height },
    children: [],
    ...extras,
  };
}

test("detects empty rectangles named like input fields", () => {
  const node = {
    id: "form-1",
    name: "Contact Form",
    children: [
      rect("f1", "Full Name"),
      rect("f2", "Email"),
      rect("f3", "Message", 320, 88),
      {
        id: "btn",
        name: "Submit",
        bounds: { width: 120, height: 44 },
        text: "Send",
        children: [],
      },
    ],
  };
  const widget = tryBuildProWidgetSection(node, false, planEntryForm());
  assert.ok(widget, "form widget should be built");
  const fields = widget.settings.form_fields;
  assert.equal(fields.length, 3, "submit button should be excluded");

  const byLabel = Object.fromEntries(fields.map((f) => [f.field_label, f]));
  assert.equal(byLabel["Full name"]?.field_type || byLabel["Full Name"]?.field_type, "text");
  assert.equal(byLabel.Email.field_type, "email");
  assert.equal(byLabel.Message.field_type, "textarea");
});

test("detects rectangles whose only child is a placeholder text node", () => {
  const node = {
    id: "form-2",
    name: "Newsletter",
    children: [
      rect("f1", "Wrapper", 320, 48, {
        children: [
          {
            id: "p1",
            name: "Placeholder",
            text: "Enter your email",
            bounds: { width: 200, height: 16 },
          },
        ],
      }),
      rect("f2", "PhoneWrapper", 320, 48, {
        children: [
          { id: "p2", text: "Phone number", bounds: { width: 200, height: 16 } },
        ],
      }),
    ],
  };
  const widget = tryBuildProWidgetSection(node, false, planEntryForm());
  assert.ok(widget);
  const fields = widget.settings.form_fields;
  assert.equal(fields.length, 2);
  assert.equal(fields[0].field_type, "email");
  assert.equal(fields[1].field_type, "tel");
});

test("excludes submit-like buttons regardless of size", () => {
  const node = {
    id: "form-3",
    name: "ShortForm",
    children: [
      rect("f1", "Email"),
      {
        id: "btn",
        name: "Get Started",
        bounds: { width: 200, height: 50 },
        text: "Get Started",
        children: [],
      },
      {
        id: "btn2",
        name: "Sign up button",
        bounds: { width: 200, height: 50 },
        children: [],
      },
    ],
  };
  const widget = tryBuildProWidgetSection(node, false, planEntryForm());
  assert.ok(widget);
  assert.equal(widget.settings.form_fields.length, 1, "only Email is a form field");
});

test("marks required when name contains '*' or 'required'", () => {
  const node = {
    id: "form-4",
    name: "Lead",
    children: [
      rect("f1", "Email *"),
      rect("f2", "Phone required"),
      rect("f3", "Company"),
    ],
  };
  const widget = tryBuildProWidgetSection(node, false, planEntryForm());
  assert.ok(widget);
  const required = widget.settings.form_fields.map((f) => f.required);
  assert.deepEqual(required, ["true", "true", ""]);
});
