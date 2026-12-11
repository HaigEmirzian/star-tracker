const SNAPSHOT_URL =
  "https://raw.githubusercontent.com/HaigEmirzian/star-tracker/robotaxi-mileage-data/robotaxi-mileage.json";

export async function GET() {
  try {
    const response = await fetch(SNAPSHOT_URL, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const snapshot: { miles?: unknown; observedAt?: unknown } | null = await response.json();
      const { miles, observedAt } = snapshot ?? {};
      const observedMs = typeof observedAt === "string" ? Date.parse(observedAt) : NaN;
      if (
        typeof miles === "number" &&
        Number.isSafeInteger(miles) &&
        miles > 0 &&
        Number.isFinite(observedMs) &&
        observedMs <= Date.now()
      ) {
        return Response.json({ miles, observedAt });
      }
    }
  } catch {
    // Keep the most recent reading already shown on the dashboard.
  }

  return Response.json({ error: "Robotaxi mileage is temporarily unavailable." }, { status: 503 });
}
