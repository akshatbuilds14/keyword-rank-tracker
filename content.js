(() => {
  const bodyText = (document.body?.innerText || "").toLowerCase();
  // Scope human-check detection to the actual challenge UI / URL, never to
  // whole-page text: a normal results page for a keyword like
  // "best captcha solver" mentions captcha/recaptcha in its results and
  // must not pause the scan.
  const challengeUi = document.querySelector(
    'form[action*="/sorry"], #captcha-form, .g-recaptcha, [data-sitekey], ' +
    'iframe[src*="recaptcha"], iframe[src*="/sorry"], input[name="captcha"]'
  );
  const challengeUrl = /(^|\.)consent\.google\./i.test(location.hostname) ||
    location.pathname.startsWith("/sorry");
  const primaryRootEarly = document.querySelector("#rso") || document.querySelector("#search");
  // Strong block wording only counts when there is no results container,
  // so result text about CAPTCHAs cannot false-trigger it.
  const blockTextNoResults = !primaryRootEarly &&
    /unusual traffic|our systems have detected|prove you are human|verify you are human|before you continue to google|automated queries/.test(bodyText);
  if (challengeUi || challengeUrl || blockTextNoResults) {
    chrome.runtime.sendMessage({ type: "HUMAN_CHECK", reason: challengeUrl ? "consent-or-blocked" : "verification" });
    return;
  }
  // A genuine "no results" page is a valid empty result, not a block.
  const noResults = /did not match any documents|no results found for/.test(bodyText);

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
      if (a.closest("#tads, #tadsb, [data-text-ad], [data-ad], .related-question-pair, g-accordion-expander, [data-init_as], " +
        // Featured snippets, Top Stories / news and video carousels are not
        // organic listings and must not shift organic ranks.
        ".xpdopen, .kp-blk, .g-blk, [data-attrid='wa:/description'], g-scrolling-carousel, " +
        "g-section-with-header, .mnr-c, [data-vid], video-voyager")) {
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
            hostname = u.hostname.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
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

  // Blocked/consent/empty page: no results container, or a container with
  // zero extracted organic links and no genuine "no results" message.
  // Pause (human-check style) instead of letting the caller record NF.
  if (!noResults && (!primaryRoot || links.length === 0)) {
    chrome.runtime.sendMessage({ type: "HUMAN_CHECK", reason: "blocked-or-empty" });
    return;
  }

  chrome.runtime.sendMessage({
    type: "SCRAPED",
    noResults,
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
