import { test, expect } from '@playwright/test';

/**
 * **模型三页**（2026-12-18 拆三页那一刀）—— 真浏览器级。
 * ============================================================================
 *
 * ## 这一族钉的是什么
 *
 * ⚠️ **旧版这一族断言「`/models` 页上有『云端供应商』『本地引擎』两个 tab」**
 * —— 那两个 tab 已经**拆成三页**（资产／行为／接入）：
 *
 *   · `/models` ⇒ **本地模型**（装了什么、能下什么）—— 页头「本地模型」；
 *   · `/models/defaults` ⇒ **默认模型**（每种能力默认用哪个）—— 页头「默认模型」；
 *   · `/providers` ⇒ **供应商接入** —— 页头「大模型服务提供商」。
 *
 * ⚠️ **旧入口 `/models/download` 现在只是重定向** ⇒ ⇒ 侧栏那一格归「本地模型」。
 *
 * ⚠️ **侧栏那一格的名字与页头不是同一句** —— 侧栏是「供应商接入」，
 * 页头是「大模型服务提供商」⇒ ⇒ 两处分别断言，不许拿一个顶另一个。
 */

/** 进「供应商接入」那一页（云供应商那张表在那儿）。 */
async function gotoProviders(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/providers');
  await page.waitForLoadState('networkidle');
}

test.describe('模型三页（本地模型／默认模型／供应商接入）', () => {
  test.beforeEach(async ({ page }) => {
    // Set setup complete to skip onboarding
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('shadow_setup_complete', 'true');
    });
  });

  test('本地模型页页头（/models）', async ({ page }) => {
    await page.goto('/models');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h1')).toContainText('本地模型');
  });

  test('默认模型页页头（/models/defaults）', async ({ page }) => {
    await page.goto('/models/defaults');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h1')).toContainText('默认模型');
  });

  test('供应商接入页页头（/providers）', async ({ page }) => {
    await gotoProviders(page);

    await expect(page.locator('h1')).toContainText('大模型服务提供商');
  });

  test('侧栏三格各自指向那一页（拆页之后侧栏是三格，不是两格）', async ({ page }) => {
    await page.goto('/chat');
    await page.waitForLoadState('networkidle');

    // ⚠️ **「能力」段默认收起** ⇒ ⇒ 先展开它（否则那一格根本不在 DOM 里）。
    await page
      .locator('aside')
      .getByRole('button', { name: '能力', exact: true })
      .click();

    await expect(
      page.getByRole('link', { name: '供应商接入', exact: true }),
    ).toHaveAttribute('href', '/providers');
    await expect(
      page.getByRole('link', { name: '本地模型', exact: true }),
    ).toHaveAttribute('href', '/models');
    await expect(
      page.getByRole('link', { name: '默认模型', exact: true }),
    ).toHaveAttribute('href', '/models/defaults');
  });

  test('添加供应商按钮存在', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await expect(addButton).toBeVisible();
  });

  test('打开添加供应商模态框', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await addButton.click();

    // Check for the modal heading
    await expect(page.getByRole('heading', { name: '添加供应商' })).toBeVisible();
  });

  test('模态框显示供应商列表', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await addButton.click();

    // Check for provider buttons in the modal
    await expect(page.locator('button:has-text("Xiaomi MiMo")')).toBeVisible();
    await expect(page.locator('button:has-text("OpenAI")')).toBeVisible();
    await expect(page.locator('button:has-text("DeepSeek")')).toBeVisible();
    await expect(page.locator('button:has-text("Anthropic")')).toBeVisible();
  });

  test('选择供应商后自动填充 API 地址', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await addButton.click();

    await page.locator('button:has-text("Xiaomi MiMo")').click();

    const apiBaseInput = page.locator('input[placeholder*="api"]');
    await expect(apiBaseInput).toHaveValue('https://api.xiaomimimo.com/v1');
  });

  test('添加供应商成功', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await addButton.click();

    const nameInput = page.locator('input[placeholder="OpenAI"]');
    // ⚠️ 2026-11-11 真机实测（刀 O）：名字必须**唯一** ⇒ ⇒ 否则同一个名字
    //   会被写进大脑**多次**（E2E 之间共享大脑状态）⇒ ⇒ 页面上出现多个同名卡片
    //   ⇒ ⇒ Playwright strict mode 直接判红（实测：resolved to 2 elements）。
    const providerName = 'Test Provider ' + Date.now();
    await nameInput.fill(providerName);

    await page.locator('button:has-text("DeepSeek")').click();

    // Use the button with exact text "添加" (not "添加供应商")
    const submitButton = page.getByRole('button', { name: '添加', exact: true });
    await submitButton.click();

    // ⚠️ 2026-11-11 真机实测（刀 O）：这条原来**一条断言都没有**
    //   ⇒ ⇒ 点完就结束 ⇒ ⇒ 「添加供应商成功」这个宣称**没有任何东西在核**
    //   ⇒ ⇒ 补结果断言。
    //   ⚠️ 真机实测：提交后弹窗**没关**（按钮仍可见）⇒ ⇒ 不能断言它消失。
    //   ⇒ ⇒ 断言「供应商名字出现在页面上」——那才是「添加成功」被核到了。
    //   ⚠️ 用 `.first()`：大脑里可能已经有**同名**的历史条目（E2E 共享状态）
    //   ⇒ ⇒ strict mode 会因为多个同名元素判红 ⇒ ⇒ 认第一个即可。
    await expect(page.getByText(providerName).first()).toBeVisible();
  });

  test('取消添加供应商', async ({ page }) => {
    await gotoProviders(page);

    const addButton = page.locator('button:has-text("添加供应商")').first();
    await addButton.click();

    const cancelButton = page.locator('button:has-text("取消")');
    await cancelButton.click();

    // ⚠️ 2026-11-11 真机实测（刀 O）：这条原来**一条断言都没有**
    //   ⇒ ⇒ 「取消」这个宣称没有任何东西在核 ⇒ ⇒ 补结果断言：
    //   ⇒ ⇒ 弹窗真的关掉了（取消按钮不见了）。
    await expect(cancelButton).toBeHidden();
  });
});
