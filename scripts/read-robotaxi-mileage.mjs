import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const REPORT_URL = "https://www.tesla.com/robotaxi/safety";
const COUNTER = "#robotaxi-fsd-distance";

async function main(outputPath) {
  if (!outputPath) throw new Error("A mileage output path is required.");

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    const response = await page.goto(REPORT_URL, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    if (!response?.ok()) throw new Error(`Tesla report returned ${response?.status()}.`);

    const initial = await page.locator(COUNTER).innerText({ timeout: 20_000 });
    // Tesla ships a dated placeholder and updates the counter in the browser.
    // Wait for it to move before saving a reading.
    const updated = await page.waitForFunction(
      ({ selector, previous }) => {
        const text = document.querySelector(selector)?.textContent?.trim();
        return text && text !== previous && /^\d{1,3}(,\d{3})+$/.test(text) ? text : null;
      },
      { selector: COUNTER, previous: initial.trim() },
      { timeout: 20_000, polling: 250 },
    );
    const text = await updated.jsonValue();
    const miles = Number(text.replaceAll(",", ""));
    if (!Number.isSafeInteger(miles) || miles <= 0) {
      throw new Error("Tesla's Robotaxi counter did not return a valid mileage.");
    }

    const reading = { miles, observedAt: new Date().toISOString() };
    await writeFile(outputPath, JSON.stringify(reading) + "\n");
    console.log(`Tesla Robotaxi counter: ${text} miles at ${reading.observedAt}`);
  } finally {
    await browser.close();
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
