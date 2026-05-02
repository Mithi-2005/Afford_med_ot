const { Log } = require("../../../logging_middleware");

async function fetchFromTestServer(endpointPath) {
  const token = process.env.AFFORDMED_AUTH_TOKEN;
  const authorization = token
    ? token.startsWith("Bearer ")
      ? token
      : `Bearer ${token}`
    : null;

  await Log(
    "backend",
    "debug",
    "service",
    `Preparing upstream request for ${endpointPath}`
  );

  if (!authorization) {
    await Log(
      "backend",
      "error",
      "config",
      "AFFORDMED_AUTH_TOKEN missing"
    );
    throw new Error("AFFORDMED_AUTH_TOKEN is required for protected API access");
  }

  try {
    const response = await fetch(`http://20.207.122.201/evaluation-service/${endpointPath}`, {
      headers: {
        Authorization: authorization
      }
    });

    await Log(
      "backend",
      "info",
      "service",
      `Upstream ${endpointPath} status ${response.status}`
    );

    if (!response.ok) {
      const body = await response.text();
      await Log(
        "backend",
        "error",
        "service",
        `Upstream ${endpointPath} request failed`
      );
      throw new Error(`Test server ${endpointPath} failed: HTTP ${response.status} ${body}`);
    }

    return {
      source: "api",
      payload: await response.json()
    };
  } catch (error) {
    await Log(
      "backend",
      "error",
      "service",
      `Upstream ${endpointPath} fetch threw error`
    );
    throw error;
  }
}

module.exports = { fetchFromTestServer };
