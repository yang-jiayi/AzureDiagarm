import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { FeatureType } from '../src/stores/modelSettingsStore';

const STORAGE_KEY = 'azure-diagrams-model-settings';
const env = {
  VITE_AZURE_OPENAI_ENDPOINT: 'https://test.openai.azure.com/',
  VITE_AZURE_OPENAI_DEPLOYMENT_GPT63ASTRA: 'actual-astra-alias',
};
const features: FeatureType[] = ['architectureGeneration', 'validation', 'deploymentGuide', 'blueprint'];
const bundles = new Map<string, Promise<string>>();
async function loadStore(environment = env, stored?: object, entries = new Map<string, string>()) {
  if (stored) entries.set(STORAGE_KEY, JSON.stringify(stored));
  const key = JSON.stringify(environment);
  if (!bundles.has(key)) bundles.set(key, build({
    stdin: {
      contents: `export * from './src/stores/modelSettingsStore'; export * from './src/services/aiModelRuntime';`,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, write: false, platform: 'node', format: 'cjs', logLevel: 'silent',
    define: { 'import.meta.env': key },
  }).then(result => result.outputFiles[0].text));
  const module = { exports: {} };
  new Function('module', 'exports', 'localStorage', await bundles.get(key)!)(
    module, module.exports, {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    },
  );
  return { store: module.exports as typeof import('../src/stores/modelSettingsStore')
    & typeof import('../src/services/aiModelRuntime'), entries };
}

test('only GPT-6.3 Astra resolves the exact Responses alias for every feature', async () => {
  const { store } = await loadStore();
  assert.deepEqual(store.getAvailableModels(), ['gpt-6.3-astra']);
  assert.equal(store.getModelSettings().model, 'gpt-6.3-astra');
  for (const reasoningEffort of ['low', 'medium', 'high', 'xhigh', 'max'] as const) {
    store.updateModelSettings({ reasoningEffort });
    for (const feature of features) {
      const runtime = store.resolveAIModelRuntime(feature);
      assert.equal(runtime.model, 'gpt-6.3-astra');
      assert.equal(runtime.deployment, 'actual-astra-alias');
      assert.equal(runtime.apiFormat, 'responses');
      assert.equal(runtime.maxCompletionTokens, reasoningEffort === 'max' ? 64000 : 32000);
      assert.equal(runtime.reasoningEffort, reasoningEffort);
      assert.equal(runtime.supportsVision, true);
    }
  }
});

for (const retiredModel of ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-astra', 'gpt-6.1-sol', 'claude-opus-5-5']) {
  test(`saved ${retiredModel} preference migrates safely without touching diagram history`, async () => {
    const history = JSON.stringify({ model: retiredModel, diagram: { services: [] } });
    const entries = new Map([['azure-diagrams-history', history]]);
    const { store } = await loadStore(env, {
      version: 6, model: retiredModel, reasoningEffort: 'high',
      featureOverrides: { blueprint: { model: retiredModel, reasoningEffort: 'max' }, validation: { model: retiredModel } },
    }, entries);
    assert.deepEqual(store.getModelSettings(), {
      model: 'gpt-6.3-astra', reasoningEffort: 'high',
      featureOverrides: { blueprint: { model: 'gpt-6.3-astra', reasoningEffort: 'max' } },
    });
    assert.equal(store.getModelSettingsForFeature('validation').reasoningEffort, 'high');
    assert.equal(store.resolveAIModelRuntime('blueprint').maxCompletionTokens, 64000);
    assert.deepEqual(JSON.parse(entries.get(STORAGE_KEY)!), { version: 7, ...store.getModelSettings() });
    assert.equal(entries.get('azure-diagrams-history'), history);
  });
}

test('global and feature selections persist independently', async () => {
  const { store, entries } = await loadStore();
  store.updateModelSettings({ model: 'gpt-6.3-astra', reasoningEffort: 'high' });
  store.updateFeatureOverride('validation', { model: 'gpt-6.3-astra', reasoningEffort: 'medium' });
  store.updateFeatureOverride('blueprint', { model: 'gpt-6.3-astra', reasoningEffort: 'max' });
  const snapshot = store.getModelSettings();
  snapshot.featureOverrides!.blueprint!.reasoningEffort = 'low';
  const reloaded = await loadStore(env, undefined, entries);
  assert.deepEqual(reloaded.store.getModelSettings(), store.getModelSettings());
  assert.equal(reloaded.store.getModelSettingsForFeature('blueprint').reasoningEffort, 'max');
  assert.equal(reloaded.store.getModelSettingsForFeature('validation').model, 'gpt-6.3-astra');
  assert.equal(reloaded.store.getModelSettingsForFeature('validation').reasoningEffort, 'medium');
});

test('unsupported saved reasoning normalizes to low globally and per feature without changing history', async () => {
  const history = JSON.stringify({ model: 'gpt-6.1-sol', reasoningEffort: 'none' });
  const entries = new Map([['azure-diagrams-history', history]]);
  const { store } = await loadStore(env, {
    version: 5, model: 'gpt-6.1-sol', reasoningEffort: 'none',
    featureOverrides: { blueprint: { model: 'gpt-6.3-astra', reasoningEffort: 'none' } },
  }, entries);
  assert.equal(store.getModelSettings().reasoningEffort, 'low');
  assert.equal(store.getModelSettingsForFeature('blueprint').reasoningEffort, 'low');
  assert.equal(store.resolveAIModelRuntime('blueprint').reasoningEffort, 'low');
  const saved = JSON.parse(entries.get(STORAGE_KEY)!);
  assert.equal(saved.reasoningEffort, 'low');
  assert.equal(saved.featureOverrides.blueprint.reasoningEffort, 'low');
  assert.equal(entries.get('azure-diagrams-history'), history);
});

test('missing endpoint or alias fails closed even with both retired deployments present', async () => {
  for (const missing of Object.keys(env)) {
    const environment = {
      ...env, [missing]: ' ', VITE_AZURE_OPENAI_DEPLOYMENT_GPT62ASTRA: 'old-astra', VITE_AZURE_OPENAI_DEPLOYMENT_GPT62SOL: 'old-sol',
    };
    const { store } = await loadStore(environment);
    assert.deepEqual(store.getAvailableModels(), []);
    assert.equal(store.isAnyAIModelConfigured(), false);
    assert.throws(() => store.resolveAIModelRuntime('blueprint'), { code: 'managed_model_not_configured' });
  }
});

test('managed capture identity cannot be forged, changed or redirected after selection edits', async () => {
  const { store } = await loadStore();
  const capture = store.captureRuntimeModelOverride('validation');
  assert.equal(store.resolveAIModelRuntime('validation', { ...capture }).connection, capture.connection);
  assert.throws(() => store.resolveAIModelRuntime('validation', { ...capture, connection: { ...capture.connection! } }), { code: 'stale_ai_configuration' });
  assert.throws(() => store.resolveAIModelRuntime('validation', { ...capture, reasoningEffort: 'high' }), { code: 'stale_ai_configuration' });
  store.updateModelSettings({ reasoningEffort: 'max' });
  store.updateModelSettings({ reasoningEffort: 'low' });
  assert.throws(() => store.resolveAIModelRuntime('validation', capture), { code: 'stale_ai_configuration' });
});

test('explicit overrides use a requested model and reject unsupported reasoning', async () => {
  const { store } = await loadStore();
  assert.equal(store.resolveAIModelRuntime('blueprint', { model: 'gpt-6.3-astra', reasoningEffort: 'high' }).apiFormat, 'responses');
  for (const reasoningEffort of ['none', 'minimal'] as const) {
    assert.throws(() => store.resolveAIModelRuntime('blueprint', { model: 'gpt-6.3-astra', reasoningEffort }), { code: 'unsupported_reasoning_effort' });
  }
  for (const model of ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-astra', 'gpt-5.6-sol', '__proto__', 'constructor', undefined]) {
    assert.throws(() => Reflect.apply(store.updateModelSettings, undefined, [{ model }]), { code: 'unsupported_ai_model' });
    assert.throws(() => Reflect.apply(store.getDeploymentName, undefined, [model]), { code: 'unsupported_ai_model' });
    assert.throws(() => Reflect.apply(store.resolveAIModelRuntime, undefined, ['blueprint', { model, reasoningEffort: 'max' }]), { code: 'unsupported_ai_model' });
  }
});
