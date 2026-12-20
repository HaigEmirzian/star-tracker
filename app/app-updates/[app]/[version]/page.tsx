import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { appStoreSources, findRelease, releases } from "../../releases";
import styles from "../../reports.module.css";

type Props = { params: Promise<{ app: string; version: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return releases.map(({ app, version }) => ({ app, version }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { app, version } = await params;
  const release = findRelease(app, version);
  if (!release) notFound();

  return {
    title: `${appStoreSources[release.app].name} ${release.version} | Star Tracker`,
    description: release.summary,
  };
}

export default async function ReleasePage({ params }: Props) {
  const { app, version } = await params;
  const release = findRelease(app, version);
  if (!release) notFound();

  const source = appStoreSources[release.app];
  return (
    <article aria-labelledby="release-title">
      <header>
        <p className={styles.version}>{source.name} · {release.version}</p>
        <h1 id="release-title" className={styles.title}>{release.title}</h1>
        <p className={styles.deck}>{release.summary}</p>
      </header>
      <figure className={styles.timeline}>
        <figcaption>App Store version comparison</figcaption>
        <div className={styles.track}>
          <div><small>Previous release</small><strong>{release.previousVersion}</strong></div>
          <span aria-hidden="true">→</span>
          <div><small>This release</small><strong>{release.version}</strong></div>
        </div>
      </figure>
      <section aria-labelledby="confirmed-changes">
        <h2 id="confirmed-changes" className={styles.sectionTitle}>What Tesla confirmed</h2>
        <div className={styles.features}>
          {release.details.map((detail) => (
            <details key={detail.title}>
              <summary>{detail.title}</summary>
              <p>{detail.text}</p>
            </details>
          ))}
        </div>
      </section>
      <p className={styles.source}><a href={source.url}>U.S. App Store version history</a></p>
      <footer className={styles.footer}>Independent fan coverage based on public release notes.</footer>
    </article>
  );
}
