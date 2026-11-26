const HELPBOT_CONFIG = {
  portalUrl: "http://YOUR_SERVER:PORT",
  serverUrl: "http://YOUR_SERVER:PORT/api", 
  clientToken: "****",
};

async function refreshHelpBotConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["portalUrl", "serverUrl", "clientToken", "localGeminiApiKey"], (data) => {
      if (data.portalUrl) HELPBOT_CONFIG.portalUrl = data.portalUrl;
      if (data.serverUrl) HELPBOT_CONFIG.serverUrl = data.serverUrl;
      if (data.clientToken) HELPBOT_CONFIG.clientToken = data.clientToken;
      if (data.localGeminiApiKey) HELPBOT_CONFIG.localGeminiApiKey = data.localGeminiApiKey;
      resolve(HELPBOT_CONFIG);
    });
  });
}

window.HELPBOT_CONFIG = HELPBOT_CONFIG;
window.refreshHelpBotConfig = refreshHelpBotConfig;