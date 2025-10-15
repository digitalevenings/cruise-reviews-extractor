import "dotenv/config";
import { extractCruiselines, extractCruiselineShips, extractShipEditorReview } from "./libs/cruise-scraper.js";
import fs from "fs";
import path from "path";

// Check for command line flags
const args = process.argv.slice(2);
const CLEAN_CACHE = args.includes("--clean-cache");

// Parse output format
const formatArg = args.find((arg) => arg.startsWith("--format="));
const OUTPUT_FORMAT = formatArg ? formatArg.split("=")[1] : "jsonl";

if (!["jsonl", "csv"].includes(OUTPUT_FORMAT)) {
  console.error(`Invalid format: ${OUTPUT_FORMAT}. Use --format=jsonl or --format=csv`);
  process.exit(1);
}

const getOutputFiles = () => {
  const ext = OUTPUT_FORMAT === "csv" ? "csv" : "jsonl";
  return {
    reviews: `./output/editor-reviews.${ext}`,
    report: `./output/report.txt`,
  };
};

const REVIEWS_FILE = () => getOutputFiles().reviews;
const REPORT_FILE = () => getOutputFiles().report;
const CACHE_FILE = "./.cache/cruiseline-ships-cache.json";
const CRUISELINES_CACHE_FILE = "./.cache/cruiselines-cache.json";
const SCRAPED_SHIPS_FILE = `./.cache/scraped-ships-${OUTPUT_FORMAT}.json`;

// Blacklist of travel agencies and booking sites (not actual cruise lines)
const TRAVEL_AGENCY_BLACKLIST = [
  "avoya-travel",
  "cruise-hub",
  "cruisebound",
  "cruisesonly",
  "cruisewise",
  "costco-travel",
  "expedia-cruiseshipcenters",
  "vacations-to-go",
];

/**
 * Escapes a CSV field
 * @param {*} field - Field to escape
 * @returns {string} Escaped field
 */
function escapeCsvField(field) {
  if (field === null || field === undefined) return "";
  const str = typeof field === "object" ? JSON.stringify(field) : String(field);
  if (str.includes('"') || str.includes(",") || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts an object to CSV row
 * @param {Object} data - Data object
 * @param {Array} headers - CSV headers
 * @returns {string} CSV row
 */
function objectToCsvRow(data, headers) {
  return headers.map((header) => escapeCsvField(data[header])).join(",");
}

/**
 * Appends data to output file (JSONL or CSV)
 * @param {string} filePath - Path to the output file
 * @param {Object} data - Data to append
 */
function appendToOutput(filePath, data) {
  if (OUTPUT_FORMAT === "csv") {
    const headers = ["cruiseline", "ship", "editor_review", "dining", "activities", "cabins", "scraped_at"];

    // Write CSV header if file doesn't exist
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, headers.join(",") + "\n");
    }

    // Append CSV row
    const row = objectToCsvRow(data, headers);
    fs.appendFileSync(filePath, row + "\n");
  } else {
    // JSONL format
    const line = JSON.stringify(data) + "\n";
    fs.appendFileSync(filePath, line);
  }
}

/**
 * Loads the cruise line ships cache
 * @returns {Object} Cache object with cruise line slugs as keys
 */
function loadCache() {
  if (fs.existsSync(CACHE_FILE)) {
    const content = fs.readFileSync(CACHE_FILE, "utf-8");
    return JSON.parse(content);
  }
  return {};
}

/**
 * Saves the cruise line ships cache
 * @param {Object} cache - Cache object to save
 */
function saveCache(cache) {
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
}

/**
 * Loads the set of already scraped ships
 * @returns {Set} Set of ship keys in format "cruiseline/ship"
 */
function loadScrapedShips() {
  if (fs.existsSync(SCRAPED_SHIPS_FILE)) {
    const content = fs.readFileSync(SCRAPED_SHIPS_FILE, "utf-8");
    const data = JSON.parse(content);
    return new Set(data);
  }
  return new Set();
}

/**
 * Saves the set of scraped ships
 * @param {Set} scrapedShips - Set of ship keys
 */
function saveScrapedShips(scrapedShips) {
  fs.writeFileSync(SCRAPED_SHIPS_FILE, JSON.stringify([...scrapedShips], null, 2));
}

async function work() {
  // Create directories
  const outputDir = "./output";
  const cacheDir = "./.cache";
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  // Clear report file at start of each run
  if (fs.existsSync(REPORT_FILE())) {
    fs.unlinkSync(REPORT_FILE());
  }

  // Handle clean cache flag
  if (CLEAN_CACHE) {
    console.log("🧹 Cleaning cache...");
    if (fs.existsSync(CACHE_FILE)) fs.unlinkSync(CACHE_FILE);
    if (fs.existsSync(CRUISELINES_CACHE_FILE)) fs.unlinkSync(CRUISELINES_CACHE_FILE);
    if (fs.existsSync(SCRAPED_SHIPS_FILE)) fs.unlinkSync(SCRAPED_SHIPS_FILE);
    if (fs.existsSync(REVIEWS_FILE())) fs.unlinkSync(REVIEWS_FILE());
    console.log("✓ Cache cleaned\n");
  }

  console.log(`Output format: ${OUTPUT_FORMAT.toUpperCase()}\n`);

  console.log("Step 1: Loading cruise lines from /cruise-ships/...");
  let cruiselines;

  // Check if cruise lines are cached
  if (fs.existsSync(CRUISELINES_CACHE_FILE)) {
    console.log("  Using cached cruise lines list");
    cruiselines = JSON.parse(fs.readFileSync(CRUISELINES_CACHE_FILE, "utf-8"));
  } else {
    console.log("  Fetching cruise lines from API...");
    cruiselines = await extractCruiselines();
    // Save to cache
    fs.writeFileSync(CRUISELINES_CACHE_FILE, JSON.stringify(cruiselines, null, 2));
  }

  console.log(`Found ${cruiselines.length} cruise lines`);

  // Filter out travel agencies
  const filteredCruiselines = cruiselines.filter(
    (cl) => !TRAVEL_AGENCY_BLACKLIST.includes(cl.slug)
  );
  const filtered = cruiselines.length - filteredCruiselines.length;
  if (filtered > 0) {
    console.log(`Filtered out ${filtered} travel agencies/booking sites`);
  }
  console.log(`Processing ${filteredCruiselines.length} actual cruise lines\n`);

  console.log("Step 2: Loading cache and fetching ships from each cruise line page...");
  const cache = loadCache();
  let cacheHits = 0;
  let cacheMisses = 0;
  const ships = [];
  let processedCruiselines = 0;

  const maxConcurrency = parseInt(process.env.SCRAPERAPI_MAX_THREADS || "3", 10);

  // Separate cruise lines into cached and uncached
  const cachedCruiselines = [];
  const uncachedCruiselines = [];

  for (const cruiseline of filteredCruiselines) {
    if (cache[cruiseline.slug]) {
      cachedCruiselines.push(cruiseline);
    } else {
      uncachedCruiselines.push(cruiseline);
    }
  }

  // Process cached cruise lines immediately
  for (const cruiseline of cachedCruiselines) {
    for (const ship of cache[cruiseline.slug]) {
      ships.push({
        cruiseline_slug: cruiseline.slug,
        ship_slug: ship.slug,
      });
    }
    processedCruiselines++;
    cacheHits++;
    console.log(`  [${processedCruiselines}/${filteredCruiselines.length}] ${cruiseline.slug}: ${cache[cruiseline.slug].length} ships (cached)`);
  }

  // Fetch uncached cruise lines with concurrency
  let cruiselineIndex = 0;

  async function fetchCruiselineWorker() {
    while (cruiselineIndex < uncachedCruiselines.length) {
      const index = cruiselineIndex++;
      const cruiseline = uncachedCruiselines[index];

      try {
        const cruiselineShips = await extractCruiselineShips(cruiseline.slug);

        // Save to cache
        cache[cruiseline.slug] = cruiselineShips;
        saveCache(cache);

        for (const ship of cruiselineShips) {
          ships.push({
            cruiseline_slug: cruiseline.slug,
            ship_slug: ship.slug,
          });
        }

        processedCruiselines++;
        cacheMisses++;
        console.log(`  [${processedCruiselines}/${filteredCruiselines.length}] ${cruiseline.slug}: ${cruiselineShips.length} ships`);
      } catch (error) {
        console.log(`  [${processedCruiselines + 1}/${filteredCruiselines.length}] ${cruiseline.slug}: ERROR - ${error.message}`);
        processedCruiselines++;
        cacheMisses++;
      }
    }
  }

  // Start workers for fetching uncached cruise lines
  if (uncachedCruiselines.length > 0) {
    const workers = [];
    for (let w = 0; w < Math.min(maxConcurrency, uncachedCruiselines.length); w++) {
      workers.push(fetchCruiselineWorker());
    }
    await Promise.all(workers);
  }

  console.log(`\nCache stats: ${cacheHits} hits, ${cacheMisses} misses`);
  console.log(`\nStep 3: Found ${ships.length} total ships to scrape`);

  // Load already scraped ships
  const scrapedShips = loadScrapedShips();
  const remainingShips = ships.filter(
    (ship) => !scrapedShips.has(`${ship.cruiseline_slug}/${ship.ship_slug}`)
  );

  // Count only ships that are in the current list
  const currentlyScrapedCount = ships.length - remainingShips.length;

  if (currentlyScrapedCount > 0) {
    console.log(`Already scraped: ${currentlyScrapedCount} ships`);
    console.log(`Remaining: ${remainingShips.length} ships`);
  }

  if (remainingShips.length === 0) {
    console.log("\n✓ All ships already scraped! Use --clean-cache to start over.\n");
    return;
  }

  const delayMs = parseInt(process.env.SCRAPERAPI_DELAY_MS || "0", 10);
  console.log(`Using ${maxConcurrency} concurrent workers`);
  if (delayMs > 0) {
    console.log(`Delay between ships: ${delayMs}ms`);
  }
  console.log();

  let successCount = 0;
  let errorCount = 0;
  let shipIndex = 0;
  const errors = []; // Track all errors for report

  // Worker function for scraping ship reviews
  async function worker() {
    while (shipIndex < remainingShips.length) {
      // Add delay between ships if configured (after first ship)
      if (delayMs > 0 && shipIndex > 0) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }

      const index = shipIndex++;
      const { cruiseline_slug, ship_slug } = remainingShips[index];

      console.log(
        `[${currentlyScrapedCount + index + 1}/${ships.length}] Processing: ${cruiseline_slug}/${ship_slug}`
      );

      try {
        // Fetch all ship sections concurrently
        const [overviewResult, diningResult, activitiesResult, cabinsResult] =
          await Promise.allSettled([
            extractShipEditorReview(cruiseline_slug, ship_slug),
            extractShipEditorReview(cruiseline_slug, ship_slug, "dining"),
            extractShipEditorReview(cruiseline_slug, ship_slug, "activities"),
            extractShipEditorReview(cruiseline_slug, ship_slug, "cabins"),
          ]);

        const extractValue = (result) =>
          result.status === "fulfilled" ? result.value : null;

        const overview = extractValue(overviewResult);
        const dining = extractValue(diningResult);
        const activities = extractValue(activitiesResult);
        const cabins = extractValue(cabinsResult);

        // Check if ALL fields are null (indicating complete failure)
        if (!overview && !dining && !activities && !cabins) {
          // Get the first error message from failed requests
          const errors = [overviewResult, diningResult, activitiesResult, cabinsResult]
            .filter(r => r.status === "rejected")
            .map(r => r.reason?.message || "Unknown error");

          throw new Error(`All sections failed: ${errors[0] || "Unknown error"}`);
        }

        // Stream to output file
        appendToOutput(REVIEWS_FILE(), {
          cruiseline: cruiseline_slug,
          ship: ship_slug,
          editor_review: overview,
          dining,
          activities,
          cabins,
          scraped_at: new Date().toISOString(),
        });

        // Mark ship as scraped
        scrapedShips.add(`${cruiseline_slug}/${ship_slug}`);
        saveScrapedShips(scrapedShips);

        successCount++;
        console.log(`  ✓ Saved: ${cruiseline_slug}/${ship_slug}`);
      } catch (error) {
        console.error(`  ✗ Failed: ${cruiseline_slug}/${ship_slug} - ${error.message}`);

        // Track error for report
        errors.push({
          cruiseline: cruiseline_slug,
          ship: ship_slug,
          error: error.message || "Unknown error",
          timestamp: new Date().toISOString(),
        });

        errorCount++;
      }
    }
  }

  // Start workers
  const workers = [];
  for (let j = 0; j < maxConcurrency; j++) {
    workers.push(worker());
  }

  // Wait for all workers to complete
  await Promise.all(workers);

  // Recalculate final counts
  const finalScrapedCount = currentlyScrapedCount + successCount;
  const finalRemainingCount = ships.length - finalScrapedCount;

  // Generate report
  const reportLines = [];
  reportLines.push("=".repeat(70));
  reportLines.push("CRUISE REVIEWS SCRAPER - RUN REPORT");
  reportLines.push("=".repeat(70));
  reportLines.push("");
  reportLines.push(`Generated: ${new Date().toISOString()}`);
  reportLines.push(`Format: ${OUTPUT_FORMAT.toUpperCase()}`);
  reportLines.push("");
  reportLines.push("=".repeat(70));
  reportLines.push("SUMMARY");
  reportLines.push("=".repeat(70));
  reportLines.push(`Total ships in database:     ${ships.length}`);
  reportLines.push(`Already scraped (before run): ${currentlyScrapedCount}`);
  reportLines.push(`Scraped this run:            ${successCount}`);
  reportLines.push(`Failed this run:             ${errorCount}`);
  reportLines.push(`Total scraped (after run):   ${finalScrapedCount}`);
  reportLines.push(`Remaining:                   ${finalRemainingCount}`);
  reportLines.push(`Completion:                  ${((finalScrapedCount / ships.length) * 100).toFixed(1)}%`);
  reportLines.push("");

  if (errors.length > 0) {
    reportLines.push("=".repeat(70));
    reportLines.push(`ERRORS (${errors.length} total)`);
    reportLines.push("=".repeat(70));
    reportLines.push("");

    // Group errors by error message
    const errorGroups = {};
    errors.forEach(err => {
      const msg = err.error;
      if (!errorGroups[msg]) {
        errorGroups[msg] = [];
      }
      errorGroups[msg].push(`${err.cruiseline}/${err.ship}`);
    });

    // Sort by frequency
    const sortedErrors = Object.entries(errorGroups).sort((a, b) => b[1].length - a[1].length);

    sortedErrors.forEach(([errorMsg, ships]) => {
      reportLines.push(`[${ships.length}x] ${errorMsg}`);
      ships.slice(0, 10).forEach(ship => {
        reportLines.push(`  - ${ship}`);
      });
      if (ships.length > 10) {
        reportLines.push(`  ... and ${ships.length - 10} more`);
      }
      reportLines.push("");
    });
  }

  reportLines.push("=".repeat(70));
  reportLines.push("OUTPUT FILES");
  reportLines.push("=".repeat(70));
  reportLines.push(`Reviews: ${REVIEWS_FILE()}`);
  reportLines.push(`Report:  ${REPORT_FILE()}`);
  reportLines.push("");

  if (finalRemainingCount > 0) {
    reportLines.push("=".repeat(70));
    reportLines.push("NEXT STEPS");
    reportLines.push("=".repeat(70));
    reportLines.push("Run the scraper again to continue with remaining ships:");
    reportLines.push(`  npm run scrape${OUTPUT_FORMAT === 'csv' ? ':csv' : ''}`);
    reportLines.push("");
    reportLines.push("Or start over from scratch:");
    reportLines.push(`  npm run scrape${OUTPUT_FORMAT === 'csv' ? ':csv' : ''}:clean`);
    reportLines.push("");
  } else {
    reportLines.push("=".repeat(70));
    reportLines.push("✓ ALL SHIPS COMPLETED!");
    reportLines.push("=".repeat(70));
    reportLines.push("");
  }

  // Write report to file
  fs.writeFileSync(REPORT_FILE(), reportLines.join("\n"));

  // Print summary to console
  console.log("\n=== Summary ===");
  console.log(`Total ships: ${ships.length}`);
  console.log(`Total scraped: ${finalScrapedCount}`);
  console.log(`Remaining: ${finalRemainingCount}`);
  console.log(`This run - Successful: ${successCount}`);
  console.log(`This run - Failed: ${errorCount}`);
  console.log(`\nReport saved to: ${REPORT_FILE()}`);

  if (finalRemainingCount > 0) {
    console.log(`\n💡 Run again to continue scraping remaining ships`);
    console.log(`   Or use --clean-cache to start over`);
  } else {
    console.log(`\n✓ All ships completed!`);
  }
}

(async () => {
  try {
    await work();
    process.exit(0);
  } catch (e) {
    console.error("Fatal error:", e);
    process.exit(1);
  }
})();
