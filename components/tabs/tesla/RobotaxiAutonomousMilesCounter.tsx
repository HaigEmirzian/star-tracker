"use client";

import { useEffect, useState } from "react";
import { robotaxiAutonomousMilesCounter } from "@/lib/data/robotaxiStatic";
import { num, SourceLink, stampUtc } from "@/components/tabs/tesla/robotaxiUi";
import { useNow } from "@/lib/hooks/useNow";

const REFRESH_MS = 5 * 60_000;
const MAX_PROJECTION_MS = 24 * 60 * 60_000;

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
        if (response.ok && !controller.signal.aborted) {
          const next: MileageReading = await response.json();
          if (!controller.signal.aborted) {
            setReading((previous) =>
              Date.parse(previous.observedAt) >= Date.parse(next.observedAt)
                ? previous
                : next,
            );
          }
        }
      } catch {
        // A transient failure should leave the last reading in place.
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
  const milesPerSecond = reading.milesPerSecond ?? robotaxiAutonomousMilesCounter.milesPerSecond;
  const projectedMiles =
    reading.miles + Math.floor((Math.min(elapsedMs, MAX_PROJECTION_MS) / 1000) * milesPerSecond);
  const status = elapsedMs >= MAX_PROJECTION_MS ? "Estimate paused · read" : "Read";

  return (
    <div className="rounded-lg border border-amber-300/35 bg-linear-to-br from-amber-400/15 via-amber-400/5 to-transparent p-4 backdrop-blur-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" aria-hidden />
        <h2 className="text-[10px] font-medium uppercase tracking-[0.18em] text-amber-100/85">
          Autonomous Robotaxi miles (estimated)
        </h2>
      </div>
      <div
        className="font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums text-amber-300"
        aria-live="off"
      >
        {num(projectedMiles)}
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
