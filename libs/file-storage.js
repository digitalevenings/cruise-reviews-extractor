import fs from "fs";
import path from "path";

const DATA_DIR = "./.output-data";

/**
 * Ensures a directory exists, creating it if necessary
 * @param {string} dirPath - Directory path to ensure
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Initializes the data directory structure
 */
export function initStorage() {
  ensureDir(DATA_DIR);
  ensureDir(path.join(DATA_DIR, "cruiselines"));
  ensureDir(path.join(DATA_DIR, "ships"));
  ensureDir(path.join(DATA_DIR, "reviews"));
}

/**
 * Saves cruise line data to a JSON file
 * @param {string} slug - Cruise line slug (used as filename)
 * @param {Object} data - Cruise line data to save
 * @returns {string} Path to saved file
 */
export function saveCruiseline(slug, data) {
  const filePath = path.join(DATA_DIR, "cruiselines", `${slug}.json`);
  ensureDir(path.dirname(filePath));

  const dataToSave = {
    slug,
    saved_at: new Date().toISOString(),
    ...data,
  };

  fs.writeFileSync(filePath, JSON.stringify(dataToSave, null, 2));
  return filePath;
}

/**
 * Loads cruise line data from a JSON file
 * @param {string} slug - Cruise line slug
 * @returns {Object|null} Cruise line data or null if not found
 */
export function loadCruiseline(slug) {
  const filePath = path.join(DATA_DIR, "cruiselines", `${slug}.json`);

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(content);
}

/**
 * Lists all cruise line slugs
 * @returns {Array<string>} Array of cruise line slugs
 */
export function listCruiselines() {
  const cruiselinesDir = path.join(DATA_DIR, "cruiselines");

  if (!fs.existsSync(cruiselinesDir)) {
    return [];
  }

  return fs
    .readdirSync(cruiselinesDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.replace(".json", ""));
}

/**
 * Saves ship data to a JSON file
 * @param {string} cruiselineSlug - Cruise line slug
 * @param {string} shipSlug - Ship slug (used as filename)
 * @param {Object} data - Ship data to save
 * @returns {string} Path to saved file
 */
export function saveShip(cruiselineSlug, shipSlug, data) {
  const shipDir = path.join(DATA_DIR, "ships", cruiselineSlug);
  ensureDir(shipDir);

  const filePath = path.join(shipDir, `${shipSlug}.json`);

  const dataToSave = {
    cruiseline_slug: cruiselineSlug,
    ship_slug: shipSlug,
    saved_at: new Date().toISOString(),
    ...data,
  };

  fs.writeFileSync(filePath, JSON.stringify(dataToSave, null, 2));
  return filePath;
}

/**
 * Loads ship data from a JSON file
 * @param {string} cruiselineSlug - Cruise line slug
 * @param {string} shipSlug - Ship slug
 * @returns {Object|null} Ship data or null if not found
 */
export function loadShip(cruiselineSlug, shipSlug) {
  const filePath = path.join(DATA_DIR, "ships", cruiselineSlug, `${shipSlug}.json`);

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(content);
}

/**
 * Checks if ship data exists
 * @param {string} cruiselineSlug - Cruise line slug
 * @param {string} shipSlug - Ship slug
 * @returns {boolean} True if ship data exists
 */
export function shipExists(cruiselineSlug, shipSlug) {
  const filePath = path.join(DATA_DIR, "ships", cruiselineSlug, `${shipSlug}.json`);
  return fs.existsSync(filePath);
}

/**
 * Lists all ships for a cruise line
 * @param {string} cruiselineSlug - Cruise line slug
 * @returns {Array<string>} Array of ship slugs
 */
export function listShips(cruiselineSlug) {
  const shipsDir = path.join(DATA_DIR, "ships", cruiselineSlug);

  if (!fs.existsSync(shipsDir)) {
    return [];
  }

  return fs
    .readdirSync(shipsDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.replace(".json", ""));
}

/**
 * Saves reviews to a JSON file
 * @param {string} cruiselineSlug - Cruise line slug
 * @param {string} shipSlug - Ship slug
 * @param {number} page - Page number
 * @param {Object} data - Reviews data to save
 * @returns {string} Path to saved file
 */
export function saveReviews(cruiselineSlug, shipSlug, page, data) {
  const reviewsDir = path.join(DATA_DIR, "reviews", cruiselineSlug, shipSlug);
  ensureDir(reviewsDir);

  const filePath = path.join(reviewsDir, `page-${page}.json`);

  const dataToSave = {
    cruiseline_slug: cruiselineSlug,
    ship_slug: shipSlug,
    page,
    saved_at: new Date().toISOString(),
    ...data,
  };

  fs.writeFileSync(filePath, JSON.stringify(dataToSave, null, 2));
  return filePath;
}

/**
 * Loads reviews from a JSON file
 * @param {string} cruiselineSlug - Cruise line slug
 * @param {string} shipSlug - Ship slug
 * @param {number} page - Page number
 * @returns {Object|null} Reviews data or null if not found
 */
export function loadReviews(cruiselineSlug, shipSlug, page) {
  const filePath = path.join(DATA_DIR, "reviews", cruiselineSlug, shipSlug, `page-${page}.json`);

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(content);
}

/**
 * Saves a summary/index file with metadata
 * @param {string} filename - Name of the summary file (without extension)
 * @param {Object} data - Data to save
 */
export function saveSummary(filename, data) {
  const filePath = path.join(DATA_DIR, `${filename}.json`);

  const dataToSave = {
    generated_at: new Date().toISOString(),
    ...data,
  };

  fs.writeFileSync(filePath, JSON.stringify(dataToSave, null, 2));
  return filePath;
}

/**
 * Loads a summary file
 * @param {string} filename - Name of the summary file (without extension)
 * @returns {Object|null} Summary data or null if not found
 */
export function loadSummary(filename) {
  const filePath = path.join(DATA_DIR, `${filename}.json`);

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(content);
}

/**
 * Clears all cruiseline data
 */
export function clearCruiselines() {
  const cruiselinesDir = path.join(DATA_DIR, "cruiselines");

  if (fs.existsSync(cruiselinesDir)) {
    fs.rmSync(cruiselinesDir, { recursive: true, force: true });
  }

  ensureDir(cruiselinesDir);
}

/**
 * Gets statistics about stored data
 * @returns {Object} Statistics object
 */
export function getStats() {
  const stats = {
    cruiselines: 0,
    ships: 0,
    reviews: 0,
  };

  const cruiselinesDir = path.join(DATA_DIR, "cruiselines");
  if (fs.existsSync(cruiselinesDir)) {
    stats.cruiselines = fs
      .readdirSync(cruiselinesDir)
      .filter((file) => file.endsWith(".json")).length;
  }

  const shipsDir = path.join(DATA_DIR, "ships");
  if (fs.existsSync(shipsDir)) {
    const cruiselines = fs.readdirSync(shipsDir);
    for (const cruiseline of cruiselines) {
      const cruiselineShipsDir = path.join(shipsDir, cruiseline);
      if (fs.statSync(cruiselineShipsDir).isDirectory()) {
        stats.ships += fs
          .readdirSync(cruiselineShipsDir)
          .filter((file) => file.endsWith(".json")).length;
      }
    }
  }

  const reviewsDir = path.join(DATA_DIR, "reviews");
  if (fs.existsSync(reviewsDir)) {
    const cruiselines = fs.readdirSync(reviewsDir);
    for (const cruiseline of cruiselines) {
      const cruiselineReviewsDir = path.join(reviewsDir, cruiseline);
      if (fs.statSync(cruiselineReviewsDir).isDirectory()) {
        const ships = fs.readdirSync(cruiselineReviewsDir);
        for (const ship of ships) {
          const shipReviewsDir = path.join(cruiselineReviewsDir, ship);
          if (fs.statSync(shipReviewsDir).isDirectory()) {
            stats.reviews += fs
              .readdirSync(shipReviewsDir)
              .filter((file) => file.endsWith(".json")).length;
          }
        }
      }
    }
  }

  return stats;
}
