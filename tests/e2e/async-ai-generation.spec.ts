import { expect, test, type Download, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function expectPng(download: Download) {
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  const stream = await download.createReadStream();
  if (!stream) throw new Error('PNG download has no readable body.');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const bytes = Buffer.concat(chunks);
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(600);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(300);
  expect(bytes.length).toBeGreaterThan(5000);
}

async function mockSupportAPIs(page: Page) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const replies: Record<string, unknown> = {
      '/api/access/me': { enabled: false, authenticated: false, allowed: true, isAdmin: false },
      '/api/runtime-config': { features: { bringYourOwnAI: true } },
      '/api/ai/budget': { available: true, concurrentRequests: 0, concurrentLimit: 2, remainingTokens: 250000, limitTokens: 250000, usedTokens: 0, reservedTokens: 0 },
    };
    return route.fulfill({
      status: Object.hasOwn(replies, path) ? 200 : 404,
      contentType: 'application/json', body: JSON.stringify(replies[path] ?? { error: 'Not found' }),
    });
  });
}

for (const scenario of ['normal', 'resume', 'sign-in-expired', 'result-expired'] as const) {
test(`MAX blueprint async progress and separate result: ${scenario}`, async ({ page }) => {
  if (scenario !== 'normal') await page.clock.install();
  await page.addInitScript(() => {
    localStorage.setItem('azure-diagram-builder.language.v1', 'en');
    localStorage.setItem('azure-diagram-builder.headerCollapsed.v1', '0');
    localStorage.setItem('azure-diagram-builder.focusMode.v1', '0');
    localStorage.setItem('azure-diagram-builder.canvasHintDismissed.v1', '1');
    localStorage.setItem('aiGenerator.mode', 'blueprint');
    localStorage.setItem('azure-diagrams-model-settings', JSON.stringify({
      version: 6, model: 'gpt-6.2-sol', reasoningEffort: 'max',
    }));
  });
  let id = '';
  let ready = false;
  const posts: Array<{ body: { reasoning: unknown; max_output_tokens: unknown } }> = [];
  const paths: string[] = [];
  const pageErrors: string[] = [];
  const loginRequests: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (request.url().startsWith('https://login.example.test/')) loginRequests.push(request.url());
  });
  const job = (status: string) => ({
    job: { id, status, elapsedMs: status === 'queued' ? 0 : 250000, deadlineAt: Date.now() + 900000, pollAfterMs: 1000 },
  });
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    paths.push(path);
    let body: unknown = {};
    let status = 200;
    if (path === '/api/access/me') body = { enabled: false, authenticated: false, allowed: true, isAdmin: false };
    else if (path === '/api/runtime-config') body = { features: { bringYourOwnAI: true } };
    else if (path === '/api/ai/budget') body = {
      available: true, concurrentRequests: 0, concurrentLimit: 2, remainingTokens: 250000, limitTokens: 250000, usedTokens: 0, reservedTokens: 0,
    };
    else if (path === '/api/openai') {
      expect(request.headers().prefer).toBe('respond-async');
      id = request.headers()['idempotency-key'];
      posts.push(request.postDataJSON());
      body = job('queued');
      status = 202;
    } else if (path === `/api/openai/jobs/${id}/result`) {
      expect(request.postData()).toBeNull();
      status = scenario === 'result-expired' ? 410 : 200;
      body = scenario === 'result-expired'
        ? { error: { source: 'job', code: 'ai_job_expired', requestId: id } } : {
        status: 'completed',
        output_text: JSON.stringify({
          title: '非同期ジョブの構成図',
          canvas: { width: 900, height: 550 },
          zones: [{ id: 'azure', label: 'Azure', kind: 'azure', x: 40, y: 70, width: 780, height: 380 }],
          nodes: [
            { id: 'functions', name: 'Azure Functions', category: 'compute', x: 160, y: 200, zone: 'azure' },
            { id: 'database', name: 'Azure Cosmos DB', category: 'databases', x: 540, y: 200, zone: 'azure' },
          ],
          edges: [{ id: 'data', from: 'functions', to: 'database', label: 'データ保存', step: 1 }],
          workflow: [{ step: 1, description: 'データを安全に保存する' }],
        }),
        usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 },
      };
    } else if (path === `/api/openai/jobs/${id}`) {
      expect(request.postData()).toBeNull();
      if (ready && scenario === 'sign-in-expired') {
        await route.fulfill({ status: 302, headers: { Location: 'https://login.example.test/' } });
        return;
      }
      body = job(ready ? scenario === 'result-expired' ? 'expired' : 'succeeded' : 'running');
    } else {
      body = { error: 'Not found' };
      status = 404;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Advanced generation', exact: true }).click();
  const generator = page.locator('.ai-architecture-modal');
  await generator.getByLabel('Architecture Description or Modification').fill('Create a Functions and Cosmos DB architecture.');
  await generator.getByRole('button', { name: 'Continue to output', exact: true }).click();
  await generator.getByRole('button', { name: 'Generate Architecture', exact: true }).click();
  const progress = generator.locator('[data-ai-job-progress="blueprint"]');
  await expect(progress).toContainText('Generating in background');
  await expect(progress).toContainText('250s elapsed');
  await expect(generator.getByRole('button', { name: 'Cancel request', exact: true })).toBeEnabled();
  const accessibility = await new AxeBuilder({ page }).include('.ai-architecture-modal')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    apiFormat: 'responses', deployment: 'playwright-gpt-6.3-astra',
    body: { model: 'playwright-gpt-6.3-astra', reasoning: { effort: 'max' } },
  });
  expect(posts[0].body.max_output_tokens).toBe(64000);
  if (scenario === 'sign-in-expired' || scenario === 'result-expired') {
    let downloads = 0;
    page.on('download', () => downloads++);
    ready = true;
    await page.clock.fastForward(10 * 60 * 60_000);
    const error = generator.getByRole('alert');
    await expect(error).toContainText(scenario === 'sign-in-expired'
      ? 'Sign-in expired while retrieving the job' : 'result is unavailable or expired');
    await expect(error).toContainText(id);
    await expect(error).toContainText('Blueprint');
    await expect(error).not.toContainText('processing time limit');
    expect(posts).toHaveLength(1);
    expect(downloads).toBe(0);
    expect(loginRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    return;
  }
  const downloading = page.waitForEvent('download', { predicate: value => value.suggestedFilename().endsWith('.png') });
  ready = true;
  if (scenario === 'resume') await page.clock.fastForward(18 * 60_000);
  await expectPng(await downloading);
  await expect(page.locator('[data-bp-arch-export-host]')).toHaveCount(0);
  expect(paths).toContain(`/api/openai/jobs/${id}/result`);
  expect(posts).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});
}

test('detached editorial PNG rendering has its own language context and cleans up after download', async ({ page }) => {
  await mockSupportAPIs(page);
  await page.goto('/');
  const downloading = page.waitForEvent('download', { predicate: value => value.suggestedFilename() === 'async-editorial-test.png' });
  await page.evaluate(async () => {
    const exporter = await import('/src/utils/exportReferencePng.ts');
    await exporter.exportReferenceArchitectureAsPng({
      title: '日本語のリファレンス構成',
      stages: [{ id: 'compute', label: '処理', services: [{ id: 'functions', name: 'Azure Functions', category: 'compute' }] }],
      connections: [],
    }, { fileName: 'async-editorial-test' });
  });
  await expectPng(await downloading);
  await expect(page.locator('[data-ref-arch-export-host]')).toHaveCount(0);
});

for (const mode of ['blueprint', 'reference'] as const) {
  test(`${mode} cancellation during real PNG encoding prevents late downloads and removes the detached root`, async ({ page }) => {
    await mockSupportAPIs(page);
    await page.goto('/');
    const result = await page.evaluate(async mode => {
      const controller = new AbortController();
      const originalEncode = HTMLCanvasElement.prototype.toDataURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      let downloads = 0;
      let encoded = false;
      let errorName = '';
      HTMLCanvasElement.prototype.toDataURL = function(type, quality) {
        const output = originalEncode.call(this, type, quality);
        encoded = true;
        controller.abort();
        return output;
      };
      HTMLAnchorElement.prototype.click = function() {
        if (this.download) downloads++;
        else originalClick.call(this);
      };
      try {
        if (mode === 'blueprint') {
          const exporter = await import('/src/utils/exportBlueprintPng.ts');
          await exporter.exportBlueprintArchitectureAsPng({
            title: 'Cancelled blueprint',
            canvas: { width: 800, height: 500 }, zones: [],
            nodes: [{ id: 'functions', name: 'Azure Functions', category: 'compute', x: 200, y: 200 }], edges: [],
          }, { signal: controller.signal });
        } else {
          const exporter = await import('/src/utils/exportReferencePng.ts');
          await exporter.exportReferenceArchitectureAsPng({
            title: 'Cancelled reference',
            stages: [{ id: 'compute', label: 'Compute', services: [{ id: 'functions', name: 'Azure Functions', category: 'compute' }] }],
            connections: [],
          }, { signal: controller.signal });
        }
      } catch (error) {
        errorName = error instanceof Error ? error.name : 'unknown';
      } finally {
        HTMLCanvasElement.prototype.toDataURL = originalEncode;
        HTMLAnchorElement.prototype.click = originalClick;
      }
      return { encoded, downloads, errorName };
    }, mode);
    expect(result).toEqual({ encoded: true, downloads: 0, errorName: 'AbortError' });
    await expect(page.locator('[data-bp-arch-export-host], [data-ref-arch-export-host]')).toHaveCount(0);
  });
}
