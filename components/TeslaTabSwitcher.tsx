"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import RobotaxiPanel, { type RobotaxiPanelProps } from "@/components/tabs/tesla/RobotaxiPanel";
import TrackerNavigation from "@/components/TrackerNavigation";

type Tab = "robotaxi" | "updates";

const TABS: { key: Tab; label: string }[] = [
  { key: "robotaxi", label: "Robotaxi" },
  { key: "updates", label: "iOS Updates" },
];

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

export interface TeslaTabSwitcherProps {
  robotaxiData: RobotaxiPanelProps;
  siteToggle?: ReactNode;
}

// Size the frame to its content so only the dashboard scrolls.
function fitReleaseNotes(frame: HTMLIFrameElement | null) {
  if (!frame) return;
  const observer = new ResizeObserver(([entry]) => {
    frame.style.height = Math.ceil(entry.contentRect.height) + "px";
  });
  function observePage() {
    observer.disconnect();
    const body = frame?.contentDocument?.body;
    if (body) observer.observe(body);
  }
  frame.addEventListener("load", observePage);
  observePage();
  return () => {
    frame.removeEventListener("load", observePage);
    observer.disconnect();
  };
}

export default function TeslaTabSwitcher({ robotaxiData, siteToggle }: TeslaTabSwitcherProps) {
  const [tab, setTab] = useState<Tab>("robotaxi");
  const buttonRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ robotaxi: null, updates: null });
  const tablistRef = useRef<HTMLDivElement>(null);

  function selectTab(key: Tab, focusButton: boolean) {
    setTab(key);
    if (focusButton) buttonRefs.current[key]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const currentIndex = TABS.findIndex((t) => t.key === tab);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      selectTab(TABS[(currentIndex + 1) % TABS.length].key, true);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      selectTab(TABS[(currentIndex - 1 + TABS.length) % TABS.length].key, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab(TABS[0].key, true);
    } else if (e.key === "End") {
      e.preventDefault();
      selectTab(TABS[TABS.length - 1].key, true);
    }
  }

  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (isTypingTarget(e.target)) return;
      if (tablistRef.current?.contains(e.target as Node)) return;

      e.preventDefault();
      setTab((current) => {
        const currentIndex = TABS.findIndex((t) => t.key === current);
        const nextIndex =
          e.key === "ArrowRight"
            ? (currentIndex + 1) % TABS.length
            : (currentIndex - 1 + TABS.length) % TABS.length;
        return TABS[nextIndex].key;
      });
    }

    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  return (
    <div className="w-full">
      <TrackerNavigation siteToggle={siteToggle}>
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="Tesla tracker section"
          onKeyDown={onKeyDown}
          className="inline-flex rounded-full border border-white/15 bg-white/5 p-1.5 backdrop-blur-sm"
        >
          {TABS.map((t) => (
            <button
              key={t.key}
              ref={(el) => {
                buttonRefs.current[t.key] = el;
              }}
              role="tab"
              id={`tesla-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`tesla-panel-${t.key}`}
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => selectTab(t.key, false)}
              className={`whitespace-nowrap rounded-full px-6 py-2 text-sm font-medium tracking-wide transition-colors ${
                tab === t.key ? "bg-white text-black" : "text-white/60 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </TrackerNavigation>

      <div role="tabpanel" id={`tesla-panel-${tab}`} aria-labelledby={`tesla-tab-${tab}`}>
        {tab === "robotaxi" && <RobotaxiPanel {...robotaxiData} />}
        {tab === "updates" && (
          <iframe
            title="Tesla and Robotaxi iOS release notes"
            src="/ios-release-notes/index.html"
            ref={fitReleaseNotes}
            className="mx-auto block w-full max-w-[1360px] rounded-xl bg-[#0e1117] ring-1 ring-white/15"
          />
        )}
      </div>
    </div>
  );
}
