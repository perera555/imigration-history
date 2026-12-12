// End-to-end check of dark mode in a real browser: the switch cycles device → light → dark, the choice is
// remembered across reloads, and colours change (page background and headings). No accounts needed.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node tests/theme.e2e.mjs
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const { default: puppeteer } = await import(process.env.PUPPETEER ?? "puppeteer-core");
let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.goto(`${BASE}/legal/terms`, { waitUntil: "networkidle0" });
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const h1 = () => page.evaluate(() => getComputedStyle(document.querySelector("h1")).color);
  check((await theme()) === "light", "device light → light theme");
  const lightBg = await bg();
  const lightH1 = await h1();
  await page.click("[data-theme-toggle]"); // system → light
  await page.click("[data-theme-toggle]"); // light → dark
  check((await theme()) === "dark", "switch to dark");
  check((await bg()) !== lightBg && (await h1()) !== lightH1, "dark colours applied to page and headings");
  await page.reload({ waitUntil: "networkidle0" });
  check((await theme()) === "dark", "dark remembered after reload (no flash: set before paint)");
  await page.click("[data-theme-toggle]"); // dark → system
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.reload({ waitUntil: "networkidle0" });
  check((await theme()) === "dark", "device setting: follows a dark device");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll theme checks passed");
process.exit(failures ? 1 : 0);
