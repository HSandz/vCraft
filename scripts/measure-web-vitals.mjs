/**
 * Đo LCP, CLS, độ trễ tương tác (xấp xỉ INP) và dung lượng tải của bốn trang công khai hay được demo.
 * Chạy trên một máy chủ production đã bật sẵn (không tự build, không tự seed):
 *
 *   node scripts/measure-web-vitals.mjs --url http://127.0.0.1:3110 [--runs 5] [--json kết-quả.json]
 *
 * Điều kiện đo: Chromium headless, bộ nhớ đệm trống mỗi lượt, tile bản đồ thay bằng ảnh cố định để
 * số đo không phụ thuộc mạng ngoài. Hai cấu hình: điện thoại 390 px với 4G chậm và CPU chậm 4 lần;
 * máy tính 1.440 px không giới hạn. Đây là số đo phòng thí nghiệm, không phải dữ liệu người dùng thật.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const baseUrl = arg('url', 'http://127.0.0.1:3110');
const runs = Number(arg('runs', '5'));
const jsonOut = arg('json', '');

const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#ebe7dc"/></svg>`;

const PROFILES = [
  {
    id: 'mobile-slow4g',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    network: { latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 },
    cpu: 4,
  },
  { id: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cpu: 1 },
];

async function batchCode() {
  const products = await (await fetch(`${baseUrl}/api/products?pageSize=20`)).json();
  for (const item of products.items ?? []) {
    const detail = await (await fetch(`${baseUrl}/api/products/${item.slug}`)).json();
    if (detail.batches?.[0]?.code) return detail.batches[0].code;
  }
  throw new Error('Không tìm thấy mã lô trong dữ liệu demo.');
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

async function measure(browser, profile, path) {
  const context = await browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  });
  const page = await context.newPage();
  await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: TILE }),
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (profile.network) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profile.network });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });

  const bytes = { script: 0, stylesheet: 0, image: 0, total: 0 };
  const types = new Map();
  cdp.on('Network.responseReceived', (event) => types.set(event.requestId, event.type));
  cdp.on('Network.loadingFinished', (event) => {
    const type = (types.get(event.requestId) ?? '').toLowerCase();
    bytes.total += event.encodedDataLength;
    if (type in bytes) bytes[type] += event.encodedDataLength;
  });

  await page.addInitScript(() => {
    const vitals = { lcp: 0, lcpElement: '', cls: 0, interaction: 0 };
    globalThis.__vitals = vitals;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        vitals.lcp = entry.startTime;
        const element = entry.element;
        vitals.lcpElement = element
          ? `${element.tagName.toLowerCase()} ${(entry.url || '').split('/').pop()}`.trim()
          : '';
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    // CLS theo cửa sổ phiên: các dịch chuyển cách nhau < 1 s, cửa sổ tối đa 5 s, lấy cửa sổ lớn nhất.
    let session = 0;
    let first = 0;
    let previous = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        if (session && entry.startTime - previous < 1000 && entry.startTime - first < 5000) {
          session += entry.value;
        } else {
          session = entry.value;
          first = entry.startTime;
        }
        previous = entry.startTime;
        vitals.cls = Math.max(vitals.cls, session);
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.interactionId) vitals.interaction = Math.max(vitals.interaction, entry.duration);
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  });

  await page.goto(`${baseUrl}${path}`, { waitUntil: 'load', timeout: 120_000 });
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(500);
  const load = await page.evaluate(() => ({ ...globalThis.__vitals }));
  const initialBytes = { ...bytes };

  // Tương tác đại diện: nhấn Tab vài lần rồi bấm nút đầu tiên trong nội dung chính không điều hướng.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const button = page.locator('main button:visible[type="button"]').first();
  if (await button.count()) await button.click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  // Cuộn hết trang để tính cả dịch chuyển bố cục khi ảnh tải lười xuất hiện.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += profile.viewport.height * 0.8) {
    await page.mouse.wheel(0, profile.viewport.height * 0.8);
    await page.waitForTimeout(120);
  }
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {});
  const after = await page.evaluate(() => ({ ...globalThis.__vitals }));
  await context.close();
  return {
    lcp: load.lcp,
    lcpElement: load.lcpElement,
    cls: after.cls,
    interaction: after.interaction,
    script: initialBytes.script,
    stylesheet: initialBytes.stylesheet,
    image: initialBytes.image,
    total: initialBytes.total,
  };
}

const code = await batchCode();
const pages = [
  ['home', '/'],
  ['map', '/ban-do'],
  ['catalog', '/hoa'],
  ['lot', `/lo/${code}`],
];
const browser = await chromium.launch();
const results = [];
for (const profile of PROFILES) {
  for (const [id, path] of pages) {
    const samples = [];
    for (let run = 0; run < runs; run += 1) samples.push(await measure(browser, profile, path));
    const row = {
      profile: profile.id,
      page: id,
      lcpMs: Math.round(median(samples.map((s) => s.lcp))),
      lcpElement: samples.at(-1).lcpElement,
      cls: Number(median(samples.map((s) => s.cls)).toFixed(3)),
      interactionMs: Math.round(median(samples.map((s) => s.interaction))),
      scriptKB: Math.round(median(samples.map((s) => s.script)) / 1024),
      cssKB: Math.round(median(samples.map((s) => s.stylesheet)) / 1024),
      imageKB: Math.round(median(samples.map((s) => s.image)) / 1024),
      totalKB: Math.round(median(samples.map((s) => s.total)) / 1024),
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}
await browser.close();
if (jsonOut) {
  writeFileSync(jsonOut, `${JSON.stringify({ runs, results }, null, 2)}\n`);
}
