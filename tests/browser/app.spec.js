// Contributor browser tests for Until Payday (single-file offline budget app).
// All data is fictional; every test starts from a clean browser profile
// (empty localStorage), so the app boots into its built-in demo state.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const LS_KEY = "untilPayday.v1";
const LS_ROLLBACK = "untilPayday.v1.preImportBackup";
const FIXTURES = path.join(__dirname, "..", "fixtures");

function readLS(page, key) {
  return page.evaluate((k) => localStorage.getItem(k), key);
}

async function readState(page) {
  const raw = await readLS(page, LS_KEY);
  return raw ? JSON.parse(raw) : null;
}

// Reset the built-in demo data to a blank state (categories kept, zeroed).
async function blankState(page) {
  await page.goto("/index.html");
  await page.click("#demoResetBtn");
  await expect(page.locator("#toast")).toContainText("Демо очищено");
}

async function addExpenseViaUI(page, amountText, note) {
  await page.click('[data-cat="c-food"]');
  await page.fill("#expAmount", amountText);
  await page.fill("#expNote", note);
  await page.click("#addExpBtn");
}

test("amount entry writes minor units and persists across reload", async ({ page }) => {
  await blankState(page);
  await addExpenseViaUI(page, "199,90", "Тестовая трата (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");

  const state = await readState(page);
  expect(state).not.toBeNull();
  expect(state.expenses).toHaveLength(1);
  expect(state.expenses[0].amountMinor).toBe(19990);
  expect(state.expenses[0].title).toBe("Тестовая трата (пример)");
  expect(state.expenses[0].categoryId).toBe("c-food");

  // Persistence: full reload must restore the same record from localStorage.
  await page.reload();
  await expect(page.locator("#historyList")).toContainText("Тестовая трата (пример)");
  const after = await readState(page);
  expect(after.expenses).toHaveLength(1);
  expect(after.expenses[0].amountMinor).toBe(19990);
});

test("invalid amount inputs are rejected without touching state", async ({ page }) => {
  await blankState(page);
  const before = await readLS(page, LS_KEY);

  for (const bad of ["abc", "-50", "0", "1,999"]) {
    await page.click('[data-cat="c-food"]');
    await page.fill("#expAmount", bad);
    await page.click("#addExpBtn");
    await expect(page.locator("#toast")).toContainText("Введите сумму");
    const state = await readState(page);
    expect(state.expenses).toHaveLength(0);
  }
  expect(await readLS(page, LS_KEY)).toBe(before);
});

test("CSV export downloads the expected document", async ({ page }) => {
  await blankState(page);
  await addExpenseViaUI(page, "199,90", "Тестовая трата CSV (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#exportBtn"),
  ]);
  expect(download.suggestedFilename()).toMatch(/^do-zarplaty-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = fs.readFileSync(await download.path(), "utf8");

  expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM for Excel
  const rows = csv.slice(1).split("\r\n");
  expect(rows[0]).toBe("date;type;category;title;amount_rub;note");
  const expenseRow = rows.find((r) => r.includes("Тестовая трата CSV (пример)"));
  expect(expenseRow).toBeTruthy();
  expect(expenseRow).toContain(";expense;");
  expect(expenseRow).toContain("Продукты");
  expect(expenseRow).toContain("199.90");
  expect(csv).toContain(";income;;;0.00;доход за период");
  expect(csv).toContain(";reserve;;;0.00;резерв");
  expect(csv).toContain(";payday_day;;;25;день зарплаты");
});

test("JSON backup export produces a valid envelope", async ({ page }) => {
  await blankState(page);
  await addExpenseViaUI(page, "42", "Тестовая трата JSON (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#backupBtn"),
  ]);
  expect(download.suggestedFilename()).toMatch(/^do-zarplaty-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const backup = JSON.parse(fs.readFileSync(await download.path(), "utf8"));

  expect(backup.format).toBe("until-payday-backup");
  expect(backup.schemaVersion).toBe(1);
  expect(backup.app).toBe("until-payday");
  expect(typeof backup.exportedAt).toBe("string");
  expect(backup.exportedAt.length).toBeGreaterThan(0);
  expect(backup.state.version).toBe(1);
  expect(backup.state.expenses).toHaveLength(1);
  expect(backup.state.expenses[0].amountMinor).toBe(4200);
});

test("JSON import: preview changes nothing, confirm applies, rollback restores", async ({ page }) => {
  await blankState(page);
  await addExpenseViaUI(page, "5,55", "Маркер до переноса (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");
  const before = await readLS(page, LS_KEY);

  // Select a valid fictional backup file -> preview must appear without touching data.
  await page.setInputFiles("#importFile", path.join(FIXTURES, "backup-valid.json"));
  const preview = page.locator("#importPreview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Предпросмотр: backup-valid.json");
  await expect(preview).toContainText("Текущие данные будут заменены");
  await expect(preview).toContainText("отката");
  expect(await readLS(page, LS_KEY)).toBe(before); // no silent overwrite
  expect(await readLS(page, LS_ROLLBACK)).toBeNull();

  // Confirm: data replaced by fixture content, rollback row appears.
  await page.click("#importApplyBtn");
  await expect(page.locator("#toast")).toContainText("Данные восстановлены из копии");
  await expect(preview).toBeHidden();
  const imported = await readState(page);
  expect(imported.settings.incomeMinor).toBe(4200000);
  expect(imported.settings.paydayDay).toBe(10);
  expect(imported.categories.map((c) => c.id)).toEqual(["fx-food", "fx-home"]);
  expect(imported.bills).toHaveLength(2);
  expect(imported.expenses).toHaveLength(2);
  await expect(page.locator("#rollbackRow")).toBeVisible();

  // Rollback: marker state returns.
  await page.click("#rollbackBtn");
  await expect(page.locator("#toast")).toContainText("Вернулись к данным до переноса");
  const restored = await readState(page);
  expect(restored.expenses).toHaveLength(1);
  expect(restored.expenses[0].title).toBe("Маркер до переноса (пример)");
  expect(restored.expenses[0].amountMinor).toBe(555);
});

test("import cancel leaves state and storage untouched", async ({ page }) => {
  await blankState(page);
  await addExpenseViaUI(page, "10", "Маркер отмены (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");
  const before = await readLS(page, LS_KEY);

  await page.setInputFiles("#importFile", path.join(FIXTURES, "backup-valid.json"));
  const preview = page.locator("#importPreview");
  await expect(preview).toBeVisible();
  await page.click("#importCancelBtn");
  await expect(preview).toBeHidden();

  expect(await readLS(page, LS_KEY)).toBe(before);
  expect(await readLS(page, LS_ROLLBACK)).toBeNull();
  await expect(page.locator("#rollbackRow")).toBeHidden();
});

const REJECTED_FILES = [
  { name: "malformed.json", buffer: Buffer.from('{ "format": broken', "utf8"), error: "не читается как JSON" },
  { file: "backup-wrong-version.json", error: "Версия схемы" },
  { file: "backup-wrong-format.json", error: "не похож на копию" },
];

for (const variant of REJECTED_FILES) {
  test(`invalid backup rejected without changing data: ${variant.file || variant.name}`, async ({ page }) => {
    await blankState(page);
    await addExpenseViaUI(page, "10", "Маркер защиты (пример)");
    await expect(page.locator("#toast")).toContainText("Трата добавлена");
    const before = await readLS(page, LS_KEY);

    const payload = variant.file
      ? path.join(FIXTURES, variant.file)
      : { name: variant.name, mimeType: "application/json", buffer: variant.buffer };
    await page.setInputFiles("#importFile", payload);

    const panel = page.locator("#importPreview");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Файл не прошёл проверку — данные не менялись");
    await expect(panel).toContainText(variant.error);

    expect(await readLS(page, LS_KEY)).toBe(before);
    expect(await readLS(page, LS_ROLLBACK)).toBeNull();
  });
}

test("oversized backup file is rejected before parsing", async ({ page }) => {
  await blankState(page);
  const before = await readLS(page, LS_KEY);
  const oversize = Buffer.alloc(1024 * 1024 + 1, "x");
  await page.setInputFiles("#importFile", {
    name: "too-big.json",
    mimeType: "application/json",
    buffer: oversize,
  });
  const panel = page.locator("#importPreview");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("слишком большой");
  await expect(panel).toContainText("данные не менялись");
  expect(await readLS(page, LS_KEY)).toBe(before);
});

test("no external network on load; full flow works with network offline", async ({ page, context }) => {
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));

  await page.goto("/index.html");
  await expect(page.locator("#hero")).toBeVisible();

  // The app must be fully self-contained: every request is same-origin.
  const external = requests.filter((u) => !u.startsWith("http://127.0.0.1:"));
  expect(external).toEqual([]);

  // Kill the network entirely; the already-loaded app must keep working.
  await context.setOffline(true);
  await page.click("#demoResetBtn");
  await expect(page.locator("#toast")).toContainText("Демо очищено");
  await addExpenseViaUI(page, "77,50", "Офлайн-трата (пример)");
  await expect(page.locator("#toast")).toContainText("Трата добавлена");

  const state = await readState(page);
  expect(state.expenses).toHaveLength(1);
  expect(state.expenses[0].amountMinor).toBe(7750);

  // Exports are generated locally (blob URLs) — must work offline too.
  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#exportBtn"),
  ]);
  const csv = fs.readFileSync(await csvDownload.path(), "utf8");
  expect(csv).toContain("Офлайн-трата (пример)");

  const [jsonDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#backupBtn"),
  ]);
  const backup = JSON.parse(fs.readFileSync(await jsonDownload.path(), "utf8"));
  expect(backup.state.expenses).toHaveLength(1);

  // Import preview offline as well.
  await page.setInputFiles("#importFile", path.join(FIXTURES, "backup-valid.json"));
  await expect(page.locator("#importPreview")).toBeVisible();
  await expect(page.locator("#importPreview")).toContainText("Предпросмотр");
});
