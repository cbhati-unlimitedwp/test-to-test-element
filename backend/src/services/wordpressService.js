const axios = require("axios");
const { createElementId } = require("../utils/elementId");
const { shouldUploadSelectionMedia } = require("../planner/exportStrategies");

async function uploadAssetsAndImport({
  siteUrl,
  username,
  applicationPassword,
  pageTitle,
  applyKitTokens,
  postStatus,
  mode,
  pageId,
  pageSlug,
  replaceSectionSourceNodeId,
  rollbackOnFailure,
  assetStrategy,
  selection,
  elementorDocument,
}) {
  const wpMode = normalizeWordPressMode(mode);
  const config = normalizeWordPressConfig({
    siteUrl,
    username,
    applicationPassword,
    pageTitle,
    applyKitTokens,
    postStatus,
    mode: wpMode,
    pageId,
    pageSlug,
    replaceSectionSourceNodeId,
  });

  const uploadedMediaIds = [];
  const mediaTracker = { ids: uploadedMediaIds };

  try {
    const resolvedAssetStrategy = String(assetStrategy || "upload");
    const selectionWithMedia = await uploadSelectionMedia(
      selection,
      config,
      mediaTracker,
      resolvedAssetStrategy,
    );
    let documentWithMedia = {
      ...elementorDocument,
      title: config.pageTitle,
      content: replaceDocumentImages(elementorDocument.content, selectionWithMedia),
    };
    // Phase F1: also rewrite images inside global header/footer templates so
    // their logos and decorative images use uploaded WP media, not data URIs.
    if (documentWithMedia.templates && typeof documentWithMedia.templates === "object") {
      const t = documentWithMedia.templates;
      const headerContent = t.header?.content
        ? replaceDocumentImages(t.header.content, selectionWithMedia)
        : null;
      const footerContent = t.footer?.content
        ? replaceDocumentImages(t.footer.content, selectionWithMedia)
        : null;
      documentWithMedia.templates = {
        header: t.header && headerContent ? { ...t.header, content: headerContent } : t.header,
        footer: t.footer && footerContent ? { ...t.footer, content: footerContent } : t.footer,
      };
    }
    documentWithMedia = await replaceInlineDataUrisInDocument(documentWithMedia, config, mediaTracker);

    if (wpMode === "replace_section") {
      documentWithMedia = await mergeReplaceSectionIntoExistingPage(documentWithMedia, config);
    }

    const resolvedPageId = await resolveTargetPageId(config);
    const importedPage = await importElementorDocument({
      ...config,
      pageId: resolvedPageId,
      elementorDocument: documentWithMedia,
    });

    return {
      page: importedPage,
      assets: collectUploadedAssets(selectionWithMedia),
      elementorDocument: documentWithMedia,
      uploadedMediaIds: [...uploadedMediaIds],
      mode: wpMode,
      pageId: importedPage?.pageId || resolvedPageId || null,
    };
  } catch (error) {
    const shouldRollback =
      rollbackOnFailure !== false && process.env.FIGMA_WP_ROLLBACK_ON_FAILURE !== "0";
    let wpRollback = { attempted: false, deletedCount: 0, errors: [] };
    if (shouldRollback && uploadedMediaIds.length > 0) {
      wpRollback = await rollbackUploadedMedia(config, uploadedMediaIds);
    }
    const wrapped = error instanceof Error ? error : new Error(String(error));
    wrapped.wpRollback = wpRollback;
    wrapped.uploadedMediaIds = uploadedMediaIds;
    throw wrapped;
  }
}

async function uploadSelectionMedia(selection, config, mediaTracker, assetStrategy = "upload") {
  const results = [];

  for (const node of selection) {
    results.push(await uploadNodeMedia(node, config, mediaTracker, assetStrategy));
  }

  return results;
}

async function uploadNodeMedia(node, config, mediaTracker, assetStrategy = "upload") {
  const children = Array.isArray(node.children)
    ? await Promise.all(
        node.children.map((child) => uploadNodeMedia(child, config, mediaTracker, assetStrategy)),
      )
    : [];

  let wordpressMedia = null;
  if (shouldUploadSelectionMedia(node, assetStrategy) && node.image?.base64) {
    wordpressMedia = await uploadMediaAsset({
      siteUrl: config.siteUrl,
      username: config.username,
      applicationPassword: config.applicationPassword,
      base64: node.image.base64,
      mimeType: `image/${node.image.format || "png"}`,
      fileName: buildAssetFileName(node),
      title: node.name,
    });
    trackUploadedMedia(mediaTracker, wordpressMedia);
  } else if (shouldUploadSelectionMedia(node, assetStrategy) && node.video?.poster?.base64) {
    wordpressMedia = await uploadMediaAsset({
      siteUrl: config.siteUrl,
      username: config.username,
      applicationPassword: config.applicationPassword,
      base64: node.video.poster.base64,
      mimeType: "image/png",
      fileName: `${buildAssetFileName(node)}-video-poster.png`,
      title: `${node.name} poster`,
    });
    trackUploadedMedia(mediaTracker, wordpressMedia);
  }

  return {
    ...node,
    wordpressMedia,
    children,
  };
}

async function uploadMediaAsset({
  siteUrl,
  username,
  applicationPassword,
  base64,
  mimeType,
  fileName,
  title,
}) {
  const binary = Buffer.from(base64, "base64");
  const response = await axios.post(`${siteUrl}/wp-json/wp/v2/media`, binary, {
    headers: {
      ...buildAuthHeaders(username, applicationPassword),
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    params: {
      title,
    },
  });

  return {
    id: response.data.id,
    url: response.data.source_url,
    mimeType: response.data.mime_type,
  };
}

async function importElementorDocument({
  siteUrl,
  username,
  applicationPassword,
  pageTitle,
  applyKitTokens,
  postStatus,
  pageId,
  elementorDocument,
}) {
  // Phase F2: PHP importer reads `document.templates`, `document.navMenu`,
  // `document.pageTemplate`, `document.figmaIdentity` from the document.
  const body = {
    title: pageTitle,
    status: postStatus || "publish",
    applyKitTokens: Boolean(applyKitTokens),
    document: elementorDocument,
  };
  if (elementorDocument?.figmaIdentity?.exportType === "header" ||
      elementorDocument?.figmaIdentity?.exportType === "footer") {
    body.skipPage = true;
  }
  if (pageId && Number(pageId) > 0) {
    body.pageId = Number(pageId);
  }

  const response = await axios.post(
    `${siteUrl}/wp-json/figma-elementor/v1/import`,
    body,
    {
      headers: {
        ...buildAuthHeaders(username, applicationPassword),
        "Content-Type": "application/json",
      },
    },
  );

  return response.data;
}

/**
 * Merge quality score (and optional small extras) into _figma_elementor_import post meta.
 * @param {{ siteUrl: string, username: string, applicationPassword: string, pageId: number, qualityScore: object }} params
 */
async function patchFigmaImportPageMeta(params) {
  const pageId = Number(params.pageId);
  if (!pageId || pageId < 1) {
    return null;
  }

  const body = { pageId };
  if (params?.qualityScore && typeof params.qualityScore === "object") {
    body.qualityScore = params.qualityScore;
  }
  if (params?.conversionPlan && typeof params.conversionPlan === "object") {
    body.conversionPlan = params.conversionPlan;
  }
  if (params?.plannerMode) {
    body.plannerMode = params.plannerMode;
  }
  if (params?.designMessiness && typeof params.designMessiness === "object") {
    body.designMessiness = params.designMessiness;
  }
  if (!body.qualityScore && !body.conversionPlan && !body.plannerMode && !body.designMessiness) {
    return null;
  }

  const response = await axios.post(
    `${params.siteUrl.replace(/\/$/, "")}/wp-json/figma-elementor/v1/page-figma-import-meta`,
    body,
    {
      headers: {
        ...buildAuthHeaders(params.username, params.applicationPassword),
        "Content-Type": "application/json",
      },
    },
  );

  return response.data;
}

/**
 * @param {string} url
 * @returns {{ mimeType: string, base64: string } | null}
 */
function parseDataImageUrl(url) {
  if (!url || typeof url !== "string" || !url.startsWith("data:image/")) {
    return null;
  }
  const match = url.match(/^data:image\/([\w+.+-]+);base64,(.+)$/i);
  if (!match) {
    return null;
  }
  return {
    mimeType: `image/${match[1]}`,
    base64: match[2],
  };
}

/**
 * Upload inline data: URIs in Elementor settings (hybrid fallback backgrounds, etc.).
 *
 * @param {object} document
 * @param {object} config
 * @returns {Promise<object>}
 */
async function replaceInlineDataUrisInDocument(document, config, mediaTracker) {
  if (!document || !Array.isArray(document.content)) {
    return document;
  }
  const cache = new Map();
  const content = await Promise.all(
    document.content.map((element) => replaceInlineDataUrisInElement(element, config, cache, mediaTracker)),
  );

  // Phase F1: also process header/footer template content.
  let templates = document.templates;
  if (templates && typeof templates === "object") {
    const next = { header: templates.header || null, footer: templates.footer || null };
    if (next.header?.content && Array.isArray(next.header.content)) {
      const headerContent = await Promise.all(
        next.header.content.map((el) => replaceInlineDataUrisInElement(el, config, cache, mediaTracker)),
      );
      next.header = { ...next.header, content: headerContent };
    }
    if (next.footer?.content && Array.isArray(next.footer.content)) {
      const footerContent = await Promise.all(
        next.footer.content.map((el) => replaceInlineDataUrisInElement(el, config, cache, mediaTracker)),
      );
      next.footer = { ...next.footer, content: footerContent };
    }
    templates = next;
  }

  return { ...document, content, ...(templates ? { templates } : {}) };
}

/**
 * @param {object} element
 * @param {object} config
 * @param {Map<string, { id: number, url: string }>} cache
 */
async function replaceInlineDataUrisInElement(element, config, cache, mediaTracker) {
  let nextSettings = element.settings;
  if (nextSettings && typeof nextSettings === "object") {
    nextSettings = await replaceInlineDataUrisInSettings(nextSettings, config, cache, mediaTracker);
  }

  const children = Array.isArray(element.elements)
    ? await Promise.all(
        element.elements.map((child) => replaceInlineDataUrisInElement(child, config, cache, mediaTracker)),
      )
    : [];

  return {
    ...element,
    settings: nextSettings,
    elements: children,
  };
}

/**
 * @param {object} settings
 * @param {object} config
 * @param {Map<string, { id: number, url: string }>} cache
 */
async function replaceInlineDataUrisInSettings(settings, config, cache, mediaTracker) {
  let next = { ...settings };
  const fields = ["background_image", "image", "poster", "image_overlay"];

  for (const field of fields) {
    const value = next[field];
    if (!value || typeof value !== "object" || typeof value.url !== "string") {
      continue;
    }
    const media = await resolveDataUriMedia(value.url, config, cache, mediaTracker);
    if (!media) {
      continue;
    }
    next = {
      ...next,
      [field]: {
        ...value,
        id: media.id,
        url: media.url,
      },
    };
    if (field === "background_image") {
      next.background_background = next.background_background || "classic";
      next.background_position = next.background_position || "center center";
      next.background_repeat = next.background_repeat || "no-repeat";
      next.background_size = next.background_size || "cover";
    }
  }

  return next;
}

/**
 * @param {string} dataUrl
 * @param {object} config
 * @param {Map<string, { id: number, url: string }>} cache
 */
async function resolveDataUriMedia(dataUrl, config, cache, mediaTracker) {
  if (cache.has(dataUrl)) {
    return cache.get(dataUrl);
  }
  const parsed = parseDataImageUrl(dataUrl);
  if (!parsed) {
    return null;
  }
  const hash = Buffer.from(parsed.base64.slice(0, 64)).toString("hex").slice(0, 12);
  const ext = parsed.mimeType.includes("svg") ? "svg" : "png";
  const wordpressMedia = await uploadMediaAsset({
    siteUrl: config.siteUrl,
    username: config.username,
    applicationPassword: config.applicationPassword,
    base64: parsed.base64,
    mimeType: parsed.mimeType,
    fileName: `figma-inline-${hash}.${ext}`,
    title: "Figma fallback",
  });
  trackUploadedMedia(mediaTracker, wordpressMedia);
  cache.set(dataUrl, wordpressMedia);
  return wordpressMedia;
}

/**
 * @param {{ ids?: number[] } | null} mediaTracker
 * @param {{ id?: number } | null} media
 */
function trackUploadedMedia(mediaTracker, media) {
  if (!mediaTracker?.ids || !media?.id) {
    return;
  }
  const id = Number(media.id);
  if (id > 0 && !mediaTracker.ids.includes(id)) {
    mediaTracker.ids.push(id);
  }
}

/**
 * @param {string} mode
 * @returns {'create' | 'update' | 'replace_section'}
 */
function normalizeWordPressMode(mode) {
  const value = String(mode || "create").toLowerCase();
  if (value === "update" || value === "replace_section") {
    return value;
  }
  return "create";
}

/**
 * @param {object} config
 * @returns {Promise<number>}
 */
async function resolveTargetPageId(config) {
  if (config.pageId && Number(config.pageId) > 0) {
    return Number(config.pageId);
  }
  if (config.pageSlug) {
    const response = await axios.get(`${config.siteUrl}/wp-json/wp/v2/pages`, {
      headers: buildAuthHeaders(config.username, config.applicationPassword),
      params: { slug: String(config.pageSlug).trim(), per_page: 1, context: "edit" },
    });
    const hit = Array.isArray(response.data) ? response.data[0] : null;
    if (hit?.id) {
      return Number(hit.id);
    }
    throw new Error(`WordPress page not found for slug "${config.pageSlug}".`);
  }
  if (config.mode === "update" || config.mode === "replace_section") {
    throw new Error("wordpress.pageId or wordpress.pageSlug is required for update modes.");
  }
  return 0;
}

/**
 * @param {object} config
 * @returns {Promise<object>}
 */
async function fetchPageElementorDocument(config) {
  const pageId = await resolveTargetPageId(config);
  const response = await axios.get(`${config.siteUrl}/wp-json/figma-elementor/v1/page-elementor-data`, {
    headers: buildAuthHeaders(config.username, config.applicationPassword),
    params: { pageId },
  });
  return {
    pageId,
    content: Array.isArray(response.data?.content) ? response.data.content : [],
  };
}

/**
 * Replace one top-level section in an existing Elementor page.
 *
 * @param {object} documentWithMedia
 * @param {object} config
 */
async function mergeReplaceSectionIntoExistingPage(documentWithMedia, config) {
  const sourceNodeId = String(config.replaceSectionSourceNodeId || "").trim();
  if (!sourceNodeId) {
    throw new Error("wordpress.replaceSectionSourceNodeId is required for replace_section mode.");
  }

  const existing = await fetchPageElementorDocument(config);
  const targetId = makeElementId(sourceNodeId);
  const newSection =
    (documentWithMedia.content || []).find((el) => String(el.id) === targetId) ||
    (documentWithMedia.content || [])[0];

  if (!newSection) {
    throw new Error("No section content available to replace on the target page.");
  }

  const existingContent = Array.isArray(existing.content) ? existing.content : [];
  const index = existingContent.findIndex((el) => String(el.id) === targetId);
  const merged =
    index >= 0
      ? existingContent.map((el, i) => (i === index ? newSection : el))
      : [...existingContent, newSection];

  return {
    ...documentWithMedia,
    content: merged,
  };
}

/**
 * @param {object} config
 * @param {number[]} mediaIds
 */
async function rollbackUploadedMedia(config, mediaIds) {
  const result = { attempted: true, deletedCount: 0, errors: [] };
  for (const rawId of mediaIds) {
    const id = Number(rawId);
    if (!id || id < 1) continue;
    try {
      await axios.delete(`${config.siteUrl}/wp-json/wp/v2/media/${id}`, {
        headers: buildAuthHeaders(config.username, config.applicationPassword),
        params: { force: true },
      });
      result.deletedCount += 1;
    } catch (error) {
      result.errors.push({
        mediaId: id,
        message: error?.response?.data?.message || error?.message || "delete failed",
      });
    }
  }
  return result;
}

function replaceDocumentImages(content, selection) {
  const imageMap = createNodeMap(selection);
  return content.map((element) => replaceElementImageSettings(element, imageMap));
}

function replaceElementImageSettings(element, imageMap) {
  const mappedNode = imageMap.get(element.id);
  let nextSettings = element.settings;

  if (mappedNode?.wordpressMedia && element.widgetType === "image") {
    const previousImage = element.settings?.image && typeof element.settings.image === "object" ? element.settings.image : {};
    nextSettings = {
      ...element.settings,
      image: {
        ...previousImage,
        id: mappedNode.wordpressMedia.id,
        url: mappedNode.wordpressMedia.url,
      },
    };
  }

  if (mappedNode?.wordpressMedia && element.widgetType === "video") {
    const media = {
      id: mappedNode.wordpressMedia.id,
      url: mappedNode.wordpressMedia.url,
      alt: mappedNode.name || "",
    };
    nextSettings = {
      ...element.settings,
      poster: { ...media },
      image_overlay: { ...media },
    };
  }

  if (mappedNode?.wordpressMedia && element.elType === "container" && (element.settings?.background_image || mappedNode.image)) {
    const previousBackground =
      nextSettings.background_image && typeof nextSettings.background_image === "object" ? nextSettings.background_image : {};
    nextSettings = {
      ...nextSettings,
      background_background: "classic",
      background_image: {
        ...previousBackground,
        id: mappedNode.wordpressMedia.id,
        url: mappedNode.wordpressMedia.url,
      },
      background_position: nextSettings.background_position || "center center",
      background_repeat: nextSettings.background_repeat || "no-repeat",
      background_size: nextSettings.background_size || "cover",
    };
  }

  return {
    ...element,
    settings: nextSettings,
    elements: Array.isArray(element.elements)
      ? element.elements.map((child) => replaceElementImageSettings(child, imageMap))
      : [],
  };
}

function createNodeMap(selection) {
  const map = new Map();

  for (const node of selection) {
    walkNode(node, map);
  }

  return map;
}

function walkNode(node, map) {
  map.set(makeElementId(node.id), node);

  if (Array.isArray(node.children)) {
    node.children.forEach((child) => walkNode(child, map));
  }
}

function collectUploadedAssets(selection) {
  const assets = [];

  for (const node of selection) {
    walkAssetNode(node, assets);
  }

  return assets;
}

function walkAssetNode(node, assets) {
  if (node.wordpressMedia) {
    assets.push({
      nodeId: node.id,
      name: node.name,
      mediaId: node.wordpressMedia.id,
      url: node.wordpressMedia.url,
    });
  }

  if (Array.isArray(node.children)) {
    node.children.forEach((child) => walkAssetNode(child, assets));
  }
}

const ALLOWED_POST_STATUSES = new Set(["publish", "draft", "pending", "private"]);

function normalizeWordPressConfig({
  siteUrl,
  username,
  applicationPassword,
  pageTitle,
  applyKitTokens,
  postStatus,
  mode,
  pageId,
  pageSlug,
  replaceSectionSourceNodeId,
}) {
  if (!siteUrl || !username || !applicationPassword) {
    throw new Error("WordPress site URL, username, and application password are required.");
  }

  const requestedStatus = String(postStatus || "").toLowerCase();
  const normalizedStatus = ALLOWED_POST_STATUSES.has(requestedStatus) ? requestedStatus : "publish";
  const wpMode = normalizeWordPressMode(mode);

  return {
    siteUrl: siteUrl.replace(/\/$/, ""),
    username,
    applicationPassword,
    pageTitle: pageTitle || "Figma Export",
    applyKitTokens: Boolean(applyKitTokens),
    postStatus: normalizedStatus,
    mode: wpMode,
    pageId: pageId ? Number(pageId) : null,
    pageSlug: pageSlug ? String(pageSlug).trim() : null,
    replaceSectionSourceNodeId: replaceSectionSourceNodeId
      ? String(replaceSectionSourceNodeId).trim()
      : null,
  };
}

function buildAuthHeaders(username, applicationPassword) {
  const auth = Buffer.from(`${username}:${applicationPassword}`).toString("base64");
  return {
    Authorization: `Basic ${auth}`,
  };
}

function buildAssetFileName(node) {
  const safeName = String(node.name || "asset")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `${safeName || "asset"}-${String(node.id).replace(/[^a-zA-Z0-9]/g, "")}.png`;
}

function makeElementId(value) {
  return createElementId(value);
}

module.exports = {
  uploadAssetsAndImport,
  patchFigmaImportPageMeta,
  replaceDocumentImages,
  replaceInlineDataUrisInDocument,
  parseDataImageUrl,
  createNodeMap,
  normalizeWordPressMode,
  mergeReplaceSectionIntoExistingPage,
  rollbackUploadedMedia,
  resolveTargetPageId,
};
