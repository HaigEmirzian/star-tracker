"use client";

import { useEffect, useState } from "react";
import { robotaxiAutonomousMilesCounter } from "@/lib/data/robotaxiStatic";
import { num, SourceLink, stampUtc } from "@/components/tabs/tesla/robotaxiUi";

const REFRESH_MS = 5 * 60_000;
const STALE_MS = 75 * 60_000;
const TESLA_REPORT = {
  source: "https://www.tesla.com/robotaxi/safety",
  sourceLabel: "Tesla Robotaxi Safety Report",
  note: "Tesla's public estimate of fleet miles driven autonomously.",
};

interface MileageReading {
  miles: number;
  observedAt: string;
}

export default function RobotaxiAutonomousMilesCounter() {
  const [reading, setReading] = useState<MileageReading | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);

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
              previous && Date.parse(previous.observedAt) >= Date.parse(next.observedAt)
                ? previous
                : next,
            );
          }
        }
      } catch {
        // A transient failure should leave the last reading in place.
      } finally {
        if (!controller.signal.aborted) {
          setCheckedAt(Date.now());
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

  const stale = reading && checkedAt - Date.parse(reading.observedAt) > STALE_MS;
  const status = reading
    ? `${stale ? "Last available" : "Read"} ${stampUtc(reading.observedAt)} UTC`
    : "Saved snapshot";

  return (
    <div className="rounded-lg border border-amber-300/35 bg-linear-to-br from-amber-400/15 via-amber-400/5 to-transparent p-4 backdrop-blur-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" aria-hidden />
        <h2 className="text-[10px] font-medium uppercase tracking-[0.18em] text-amber-100/85">
          Autonomous Robotaxi miles (estimated)
        </h2>
      </div>
      <div className="font-mono text-[32px] font-semibold leading-none tracking-tight tabular-nums text-amber-300">
        {num(reading?.miles ?? robotaxiAutonomousMilesCounter.value)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 [&>a]:text-amber-100/70 [&>a:hover]:text-amber-50">
        <SourceLink
          figure={reading ? { ...TESLA_REPORT, value: reading.miles } : robotaxiAutonomousMilesCounter}
        />
        <span className="text-[10px] text-amber-100/70">{status}</span>
      </div>
    </div>
  );
}
