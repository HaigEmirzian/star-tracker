"use client";

import { useEffect, useState } from "react";
import { robotaxiAutonomousMilesCounter } from "@/lib/data/robotaxiStatic";
import { num, SourceLink, stampUtc } from "@/components/tabs/tesla/robotaxiUi";
import { useNow } from "@/lib/hooks/useNow";

const REFRESH_MS = 5 * 60_000;
// GitHub can still serve the last snapshot when a scheduled sync fails.
// Stop projecting after two missed 30-minute reads plus a short grace period.
const MAX_PROJECTION_MS = 75 * 60_000;

interface MileageReading {
  miles: number;
  observedAt: string;
  milesPerSecond?: number;
}

const FALLBACK_READING: MileageReading = {
  miles: robotaxiAutonomousMilesCounter.value,
  observedAt: robotaxiAutonomousMilesCounter.observedAt,
  milesPerSecond: robotaxiAutonomousMilesCounter.milesPerSecond,
};

export default function RobotaxiAutonomousMilesCounter() {
  const [reading, setReading] = useState(FALLBACK_READING);
  const [syncAvailable, setSyncAvailable] = useState(false);
  const now = useNow(120);

  useEffect(() => {
    let timeout: number;
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch("/api/robotaxi-mileage", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          if (!controller.signal.aborted) setSyncAvailable(false);
          return;
        }

        const next: MileageReading = await response.json();
        if (!controller.signal.aborted) {
          setReading((previous) =>
            Date.parse(previous.observedAt) > Date.parse(next.observedAt) ? previous : next,
          );
          setSyncAvailable(true);
        }
      } catch {
        if (!controller.signal.aborted) setSyncAvailable(false);
      } finally {
        if (!controller.signal.aborted) {
          timeout = window.setTimeout(refresh, REFRESH_MS);
        }
      }
    }

    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, []);

  const observedMs = Date.parse(reading.observedAt);
  const elapsedMs = Math.max(0, (now ?? observedMs) - observedMs);
  const milesPerSecond = reading.milesPerSecond ?? 0;
  const isProjecting = syncAvailable && elapsedMs < MAX_PROJECTION_MS && milesPerSecond > 0;
  const displayedMiles = isProjecting
    ? reading.miles + Math.floor((elapsedMs / 1000) * milesPerSecond)
    : reading.miles;
  const status = isProjecting ? "Estimate from" : "Last updated";

  return (
    <div className="rounded-lg border border-amber-300/35 bg-linear-to-br from-amber-400/15 via-amber-400/5 to-transparent p-4 backdrop-blur-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isProjecting ? "bg-amber-300" : "bg-amber-300/40"}`} aria-hidden />
        <h2 className="text-[10px] font-medium uppercase tracking-[0.18em] text-amber-100/85">
          Autonomous Robotaxi miles (estimated)
        </h2>
      </div>
      <div
        className="font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums text-amber-300"
        aria-live="off"
      >
        {num(displayedMiles)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 [&>a]:text-amber-100/70 [&>a:hover]:text-amber-50">
        <SourceLink figure={{ ...robotaxiAutonomousMilesCounter, value: reading.miles }} />
        <span className="text-[10px] text-amber-100/70">
          {status} {stampUtc(reading.observedAt)} UTC
        </span>
      </div>
    </div>
  );
}
