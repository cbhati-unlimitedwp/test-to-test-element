import {
  buildExportPayload,
  ExportOptions,
  hasExportableSelection,
} from "./utils/exporter";

// __html__ is injected by Figma at runtime with the contents of manifest.json "ui": "ui.html".
// We do NOT bundle ui.html into code.js so Figma's parser does not see the word "import" inside
// it (which would trigger a "possible import expression rejected" SyntaxError on plugin load).
figma.showUI(__html__, { width: 420, height: 720 });

figma.ui.onmessage = async (message) => {
  if (message.type === "plugin:export-selection") {
    await handleExport(message.payload as ExportOptions);
  }

  if (message.type === "plugin:close") {
    figma.closePlugin();
  }
};

figma.on("selectionchange", () => {
  figma.ui.postMessage({
    type: "plugin:selection-state",
    payload: {
      count: figma.currentPage.selection.length,
      canExport: hasExportableSelection(figma.currentPage.selection),
    },
  });
});

figma.ui.postMessage({
  type: "plugin:selection-state",
  payload: {
    count: figma.currentPage.selection.length,
    canExport: hasExportableSelection(figma.currentPage.selection),
  },
});

async function handleExport(options: ExportOptions) {
  try {
    if (!hasExportableSelection(figma.currentPage.selection)) {
      throw new Error("Select at least one frame, group, component, or instance.");
    }

    const payload = await buildExportPayload(figma.currentPage.selection, options);
    const response = await fetch(options.backendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed with status ${response.status}`);
    }

    const result = await response.json();
    figma.ui.postMessage({
      type: "plugin:export-success",
      payload: result,
    });

    figma.notify("Export completed");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Export failed";
    figma.ui.postMessage({
      type: "plugin:export-error",
      payload: { message },
    });
    figma.notify(message, { error: true });
  }
}
