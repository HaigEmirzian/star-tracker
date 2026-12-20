import type { ReactNode } from "react";
import Link from "next/link";
import styles from "./reports.module.css";

export default function AppUpdatesLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.site}>
      <nav className={styles.navigation} aria-label="App updates">
        <div className={styles.wrap}>
          <Link href="/">Star Tracker</Link>
          <Link href="/app-updates">App updates</Link>
        </div>
      </nav>
      <main className={styles.wrap}>{children}</main>
    </div>
  );
}
