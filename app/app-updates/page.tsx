import type { Metadata } from "next";
import Link from "next/link";
import { appStoreSources, releases } from "./releases";
import styles from "./reports.module.css";

export const metadata: Metadata = {
  title: "Tesla and Robotaxi app updates | Star Tracker",
  description: "Independent coverage of public Tesla and Robotaxi iOS release notes.",
};

export default function AppUpdatesPage() {
  return (
    <>
      <header>
        <h1 className={styles.title}>Tesla and Robotaxi app updates</h1>
        <p className={styles.deck}>Independent coverage of public iOS release notes.</p>
      </header>
      <div className={styles.cards}>
        {releases.map((release) => (
          <article key={release.app + release.version} className={styles.card}>
            <h2>
              <Link href={`/app-updates/${release.app}/${release.version}`}>
                {appStoreSources[release.app].name} {release.version}
              </Link>
            </h2>
            <p>{release.summary}</p>
          </article>
        ))}
      </div>
    </>
  );
}
