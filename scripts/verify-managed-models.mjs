import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import policy from '../server/astra-policy.js';

export const APPROVED_GPT63_VERSION = '2026-12-11';
const ARM_API_VERSION = '2025-06-01';
const ACCOUNT_ID_RE = /^\/subscriptions\/[a-f0-9-]{36}\/resourceGroups\/[A-Za-z0-9._()-]+\/providers\/Microsoft\.CognitiveServices\/accounts\/[A-Za-z0-9-]+$/i;

function normalizedEndpoint(value) {
  const parsed = new URL(value);
  return `${parsed.origin}/`;
}

function accountEndpointMatches(account, endpoint) {
  const endpoints = [account?.properties?.endpoint, ...Object.values(account?.properties?.endpoints || {})];
  return endpoints.some(value => {
    try { return normalizedEndpoint(value) === endpoint; } catch { return false; }
  });
}

function resourceIdFor(env, name) {
  const id = env[name];
  if (!ACCOUNT_ID_RE.test(id || '')) {
    throw new Error(`A full ${name} is required for managed model verification.`);
  }
  return id;
}

export function verifyManagedModels(env, read = (url) => JSON.parse(execFileSync('az', [
  'rest', '--method', 'get', '--url', url, '--output', 'json', '--only-show-errors',
], { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }))) {
  const models = policy.managedModelsConfiguration(env);
  if (models.configured !== true || !models.astra?.configured) {
    throw new Error('The approved GPT-6.3 Astra configuration is required; no fallback is permitted.');
  }

  const id = resourceIdFor(env, 'AZURE_OPENAI_RESOURCE_ID');
  const account = read(`https://management.azure.com${id}?api-version=${ARM_API_VERSION}`);
  if (
    account?.id?.toLowerCase() !== id.toLowerCase()
    || account?.kind !== 'OpenAI'
    || !accountEndpointMatches(account, models.astra.endpoint)
  ) {
    throw new Error('GPT-6.3 Astra endpoint does not belong to the expected Azure account.');
  }

  const deploymentId = `${id}/deployments/${models.astra.deployment}`;
  const deployment = read(`https://management.azure.com${deploymentId}?api-version=${ARM_API_VERSION}`);
  const model = deployment?.properties?.model;
  if (
    deployment?.id?.toLowerCase() !== deploymentId.toLowerCase()
    || deployment?.properties?.provisioningState !== 'Succeeded'
    || model?.format !== 'OpenAI'
    || model?.name !== 'gpt-6.3-astra'
    || model?.version !== APPROVED_GPT63_VERSION
  ) {
    throw new Error(
      `GPT-6.3 Astra alias must resolve to a successfully provisioned OpenAI/gpt-6.3-astra model, version ${APPROVED_GPT63_VERSION}. No fallback is permitted.`,
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    verifyManagedModels(process.env);
    console.log('Verified GPT-6.3 Astra identity and version through ARM.');
  } catch {
    console.error('Managed model identity verification failed. Check the OpenAI resource ID, endpoint ownership, deployment identity/version and ARM read permissions; no deployment is permitted.');
    process.exitCode = 1;
  }
}
