import { robotaxiAutonomousMilesCounter } from "@/lib/data/robotaxiStatic";

const SNAPSHOT_URL =
  "https://raw.githubusercontent.com/HaigEmirzian/star-tracker/robotaxi-mileage-data/robotaxi-mileage.json";

const reviewed = {
  miles: robotaxiAutonomousMilesCounter.value,
  observedAt: robotaxiAutonomousMilesCounter.observedAt,
  milesPerSecond: robotaxiAutonomousMilesCounter.milesPerSecond,
};

export async function GET() {
  try {
    const response = await fetch(SNAPSHOT_URL, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const snapshot: { miles?: unknown; observedAt?: unknown; milesPerSecond?: unknown } | null =
        await response.json();
      const { miles, observedAt, milesPerSecond } = snapshot ?? {};
      const observedMs = typeof observedAt === "string" ? Date.parse(observedAt) : NaN;
      if (
        typeof miles === "number" &&
        Number.isSafeInteger(miles) &&
        miles > 0 &&
        Number.isFinite(observedMs) &&
        observedMs <= Date.now() &&
        observedMs >= Date.parse(reviewed.observedAt)
      ) {
        const rate =
          typeof milesPerSecond === "number" && Number.isFinite(milesPerSecond) && milesPerSecond > 0
            ? milesPerSecond
            : undefined;
        return Response.json({ miles, observedAt, milesPerSecond: rate });
      }
    }
  } catch {
    // When the collector is blocked, serve the reviewed Tesla reading below.
  }

  return Response.json(reviewed);
}
