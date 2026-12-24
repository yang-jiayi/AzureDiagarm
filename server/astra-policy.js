// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

const DEPLOYMENT_NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;
const AZURE_HOST_SUFFIXES = [
  '.openai.azure.com', '.openai.azure.us', '.openai.azure.cn',
  '.cognitiveservices.azure.com', '.cognitiveservices.azure.us', '.cognitiveservices.azure.cn',
  '.services.ai.azure.com', '.services.ai.azure.us', '.services.ai.azure.cn',
];

function normalizeHttpsOrigin(value, allowedHost) {
  let url;
  // Check the original authority too: URL normalizes away :443, empty query
  // delimiters, backslashes and other noncanonical origin spellings.
  if (typeof value !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+\/?$/.test(value)) {
    throw new Error('An allowed HTTPS origin is required.');
  }
  try { url = new URL(value); } catch { throw new Error('An allowed HTTPS origin is required.'); }
  if (url.hostname.length > 253 || !url.hostname.split('.').every(label => (
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
  )) || !allowedHost(url.hostname)) throw new Error('An allowed HTTPS origin is required.');
  return `${url.origin}/`;
}

function normalizeAzureOpenAIEndpoint(value) {
  try {
    return normalizeHttpsOrigin(value, hostname => AZURE_HOST_SUFFIXES.some(suffix => (
      hostname.endsWith(suffix) && hostname.length > suffix.length
    )));
  } catch { throw new Error('An Azure OpenAI HTTPS origin is required.'); }
}

function byoEndpointsEnabled(env = process.env) {
  const flag = env.ALLOW_BYO_AI_ENDPOINTS;
  if (flag !== undefined && flag !== '' && flag !== 'true' && flag !== 'false') {
    throw new Error('ALLOW_BYO_AI_ENDPOINTS must be true or false.');
  }
  return flag === 'true';
}

function managedModelsConfiguration(env = process.env) {
  const astra = { model: 'gpt-6.3-astra', apiFormat: 'responses' };
  const deployment = env.AZURE_OPENAI_DEPLOYMENT_GPT63ASTRA || '';
  const endpoint = env.AZURE_OPENAI_ENDPOINT || '';
  const allowed = env.AZURE_OPENAI_ALLOWED_DEPLOYMENTS || '';
  const noManagedSettings = !deployment && !endpoint && !allowed && !env.AZURE_OPENAI_RESOURCE_ID && !env.AZURE_OPENAI_API_KEY;
  for (const name of [
    'AZURE_OPENAI_DEPLOYMENT_GPT62ASTRA', 'AZURE_OPENAI_DEPLOYMENT_GPT62SOL',
    'VITE_AZURE_OPENAI_DEPLOYMENT_GPT62ASTRA', 'VITE_AZURE_OPENAI_DEPLOYMENT_GPT62SOL',
    'AZURE_OPENAI_DEPLOYMENT_GPT6ASTRA', 'AZURE_OPENAI_DEPLOYMENT_GPT61SOL',
    'AZURE_FOUNDRY_ENDPOINT', 'AZURE_FOUNDRY_RESOURCE_ID',
    'AZURE_FOUNDRY_DEPLOYMENT_OPUS55', 'AZURE_FOUNDRY_ALLOWED_DEPLOYMENTS',
    'AZURE_FOUNDRY_API_KEY',
  ]) {
    if (env[name]) throw new Error(`Remove retired managed-model setting ${name} before starting the new application.`);
  }
  if (noManagedSettings) {
    return {
      astra: { ...astra, configured: false, deployment: null, endpoint: null },
      configured: false,
    };
  }
  if (!DEPLOYMENT_NAME_RE.test(deployment) || allowed !== deployment) {
    throw new Error('GPT-6.3 Astra requires a valid alias and AZURE_OPENAI_ALLOWED_DEPLOYMENTS set to exactly that alias.');
  }
  return {
    astra: { ...astra, configured: true, deployment, endpoint: normalizeAzureOpenAIEndpoint(endpoint) },
    configured: true,
  };
}

function runtimeManagedModelsConfiguration(config, allowByoAIEndpoints = false) {
  const { model, apiFormat, deployment, configured } = config.astra;
  return {
    features: { bringYourOwnAI: allowByoAIEndpoints === true },
    ai: {
      defaultModel: model, configured,
      models: [{ model, apiFormat, deployment, configured }],
    },
  };
}

module.exports = {
  managedModelsConfiguration, runtimeManagedModelsConfiguration, byoEndpointsEnabled,
  normalizeAzureOpenAIEndpoint, normalizeHttpsOrigin, DEPLOYMENT_NAME_RE,
};
