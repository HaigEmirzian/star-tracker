import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { chromium } from "playwright";

const REPORT_URL = "https://www.tesla.com/robotaxi/safety";
const COUNTER = "#robotaxi-fsd-distance";
const SAMPLE_INTERVAL_MS = 15_000;

function parseMiles(text) {
  const miles = /^\d{1,3}(,\d{3})+$/.test(text) ? Number(text.replaceAll(",", "")) : NaN;
  if (!Number.isSafeInteger(miles) || miles <= 0) {
    throw new Error("Tesla's Robotaxi counter did not return a valid mileage.");
  }
  return miles;
}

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
    const firstMiles = parseMiles(await updated.jsonValue());
    const firstAt = Date.now();
    await setTimeout(SAMPLE_INTERVAL_MS);

    const text = (await page.locator(COUNTER).innerText({ timeout: 5_000 })).trim();
    const miles = parseMiles(text);
    const sampledAt = Date.now();
    const milesPerSecond = (miles - firstMiles) / ((sampledAt - firstAt) / 1000);
    if (milesPerSecond <= 0) throw new Error("Tesla's Robotaxi counter stopped advancing.");

    const reading = { miles, observedAt: new Date(sampledAt).toISOString(), milesPerSecond };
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
