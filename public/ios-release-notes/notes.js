const cards = document.querySelectorAll(".apps .card");
const report = document.getElementById("report");
if (window !== window.top) {
  document.getElementById("embedded").hidden = true;

  // The full-height frame can be several screens tall. Center the gallery
  // over the visible part of the tracker, not the midpoint of the article.
  function positionPreview() {
    const frame = window.frameElement;
    if (!frame) return;
    const { top, bottom } = frame.getBoundingClientRect();
    const start = Math.max(top, 0);
    const end = Math.min(bottom, window.parent.innerHeight);
    document.documentElement.style.setProperty("--preview-top", Math.max(0, start - top) + "px");
    document.documentElement.style.setProperty("--preview-height", Math.max(0, end - start) + "px");
  }

  report.addEventListener("beforetoggle", (event) => {
    if (!event.target.matches(".viewer")) return;
    if (event.newState === "open") {
      positionPreview();
      window.parent.addEventListener("scroll", positionPreview, { passive: true });
      window.parent.addEventListener("resize", positionPreview);
    } else {
      window.parent.removeEventListener("scroll", positionPreview);
      window.parent.removeEventListener("resize", positionPreview);
    }
  }, true);
}
let pending;

function showReport(card, content) {
  for (const other of cards) {
    other.setAttribute("aria-expanded", String(other === card));
  }
  report.replaceChildren(content);
  if (card.matches(":focus-visible")) report.focus({ preventScroll: true });
}

for (const card of cards) {
  card.setAttribute("aria-controls", "report");
  card.setAttribute("aria-expanded", "false");
  card.addEventListener("click", async (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    pending?.abort();
    if (card.getAttribute("aria-expanded") === "true") {
      report.replaceChildren();
      card.setAttribute("aria-expanded", "false");
      return;
    }

    const request = new AbortController();
    pending = request;
    report.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(card.href, { signal: request.signal });
      if (!response.ok) throw new Error("Release unavailable");
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const article = page.querySelector("main.wrap");
      if (!article) throw new Error("Missing release article");
      if (request.signal.aborted) return;
      const mediaLink = article.querySelector('a[href="#media"]');
      if (mediaLink) mediaLink.textContent = "View all media";
      showReport(card, article);
    } catch {
      if (request.signal.aborted) return;
      const error = document.createElement("p");
      error.setAttribute("role", "alert");
      error.textContent = "Couldn’t load the release notes. Select the card again to retry.";
      report.replaceChildren(error);
      for (const other of cards) other.setAttribute("aria-expanded", "false");
    } finally {
      if (pending === request) report.removeAttribute("aria-busy");
    }
  });
}
