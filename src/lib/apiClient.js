const fs = require("fs");
const path = require("path");

async function fetchJson({ url, fallbackPath, logger, entityName }) {
  const authToken = process.env.AFFORDMED_AUTH_TOKEN;
  const normalizedToken = authToken
    ? authToken.startsWith("Bearer ")
      ? authToken
      : `Bearer ${authToken}`
    : null;
  const headers = normalizedToken ? { Authorization: normalizedToken } : {};

  logger.info("Preparing API request", {
    entityName,
    url,
    authConfigured: Boolean(normalizedToken)
  });

  if (normalizedToken) {
    try {
      const response = await fetch(url, { headers });
      logger.info("Received API response", {
        entityName,
        status: response.status,
        ok: response.ok
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`HTTP ${response.status}: ${body}`);
      }

      const payload = await response.json();
      logger.info("Parsed API response payload", {
        entityName,
        topLevelKeys: Object.keys(payload)
      });
      return { payload, source: "api" };
    } catch (error) {
      logger.warn("API request failed, falling back to sample payload", {
        entityName,
        error: error.message
      });
    }
  } else {
      logger.warn("Authorization token missing, using sample payload", {
        entityName,
        envVar: "AFFORDMED_AUTH_TOKEN"
      });
  }

  const resolvedFallbackPath = path.join(process.cwd(), fallbackPath);
  const fileContent = fs.readFileSync(resolvedFallbackPath, "utf8");
  const payload = JSON.parse(fileContent);
  logger.info("Loaded fallback payload from disk", {
    entityName,
    fallbackPath: resolvedFallbackPath
  });
  return { payload, source: "sample" };
}

module.exports = { fetchJson };
