(() => {
  const bodyText = (document.body?.innerText || "").toLowerCase();
  if (/unusual traffic|our systems have detected|prove you are human|verify you are human|not a robot|recaptcha|captcha|automated queries/.test(bodyText)) {
    chrome.runtime.sendMessage({ type: "HUMAN_CHECK" });
    return;
  }

  // Target organic result containers within #rso or #search to exclude ads, PAA side panels, and carousels
  // Prefer Google's primary results container. #search can wrap #rso and
  // include additional modules, so scanning both can inflate positions.
  const primaryRoot = document.querySelector("#rso") || document.querySelector("#search");
  const roots = primaryRoot ? [primaryRoot] : [];
  const links = [];
  const diagnostics = [];
  let headingCandidates = 0;
  let organicIndex = 0;

  for (const root of roots) {
    // Find standard organic result wrappers (.g or similar primary result blocks) 
    // while still counting linked h3 headings inside them individually.
    const resultCards = [...root.querySelectorAll(".g, div[data-sokoban-container], div.MjjYud")];
    
    // Fallback if specific wrappers aren't matched, but filter out known non-organic containers
    const headings = [...root.querySelectorAll("a[href] h3")];
    headingCandidates += headings.length;

    for (const h3 of headings) {
      const a = h3.closest("a[href]");
      if (!a) continue;

      const rawHref = a.getAttribute("href") || a.href || "";
      let parsedUrl = null;
      let hostname = "";
      let isExcluded = false;
      let exclusionReason = "";

      // Exclude ad containers, People Also Ask (PAA), Related Searches, or video/carousel blocks
      if (a.closest("#tads, #tadsb, [data-text-ad], [data-ad], .related-question-pair, g-accordion-expander, [data-init_as]")) {
        isExcluded = true;
        exclusionReason = "Auxiliary module or Ad";
      }

      if (!isExcluded) {
        try {
          let u = new URL(a.href, location.href);
          if ((u.hostname === "www.google.com" || u.hostname === "google.com") && u.pathname === "/url") {
            const target = u.searchParams.get("q") || u.searchParams.get("url");
            if (target) {
              u = new URL(target);
            }
          }

          if (!/^https?:$/.test(u.protocol)) {
            isExcluded = true;
            exclusionReason = "Non-http protocol";
          } else if (/(^|\.)google\./i.test(u.hostname)) {
            isExcluded = true;
            exclusionReason = "Google internal URL";
          } else {
            parsedUrl = u.href;
            hostname = u.hostname.toLowerCase().replace(/^www\./, "");
          }
        } catch (e) {
          isExcluded = true;
          exclusionReason = "Malformed URL";
        }
      }

      if (!isExcluded && parsedUrl) {
        // Prevent duplicate URLs within the same page scan if triggered by multiple selectors
        if (links.some(l => l.url === parsedUrl)) {
          continue;
        }
        const itemPosition = organicIndex++;
        links.push({
          url: parsedUrl,
          hostname: hostname,
          positionWithinPage: itemPosition
        });
        diagnostics.push({
          positionWithinPage: itemPosition,
          url: parsedUrl,
          hostname: hostname,
          status: "included"
        });
      } else {
        diagnostics.push({
          positionWithinPage: null,
          url: rawHref,
          hostname: hostname,
          status: "excluded",
          reason: exclusionReason
        });
      }
    }
  }

  chrome.runtime.sendMessage({
    type: "SCRAPED",
    links,
    diagnostics: {
      pageUrl: location.href,
      headingCandidates,
      organicResults: links.length,
      extractionMethod: "linked-h3-filtered-organic",
      listings: diagnostics
    }
  });
})();
