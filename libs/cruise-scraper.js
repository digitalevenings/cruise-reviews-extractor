import "dotenv/config";

const BASE_URL = "https://www.cruisecritic.com";
const scrapeApiUrl = `${process.env.SCRAPERAPI_BASE_URL}/?api_key=${process.env.SCRAPERAPI_KEY}&url=`;

/**
 * @param {Object} obj - The object to flatten
 * @param {string} prefix - Internal parameter for recursion (key prefix)
 * @param {Object} result - Internal parameter for recursion (accumulator)
 * @returns {Object} Flattened object with dot-notation keys
 * @example
 * flatten({ a: { b: 1 } }) // returns { "a.b": 1 }
 */
function flatten(obj, prefix = "", result = {}) {
  for (const key in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;

    const newKey = prefix ? `${prefix}.${key}` : key;
    const value = obj[key];

    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      flatten(value, newKey, result);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        const arrayKey = `${newKey}.${index}`;
        if (item !== null && typeof item === "object") {
          flatten(item, arrayKey, result);
        } else {
          result[arrayKey] = item;
        }
      });
    } else {
      result[newKey] = value;
    }
  }
  return result;
}

/**
 * Extracts JSON data from CruiseCritic's Next.js __NEXT_DATA__ script tag
 * @param {string} url - The URL to fetch and extract JSON from
 * @returns {Promise<Object>} Promise resolving to the extracted JSON data with status: "success"
 * @throws {Object} Error object with status: "error", data, and message
 */
function extractJSON(url) {
  if (!url || typeof url !== "string") {
    return Promise.reject({
      status: "error",
      data: { url },
      message: "Invalid URL provided",
    });
  }

  console.log(`Fetching: ${url}`);

  return new Promise((resolve, reject) => {
    const targetUrl = `${scrapeApiUrl}${encodeURIComponent(url)}`;

    // Create abort controller for timeout
    const controller = new AbortController();
    const timeout = 90000; // 90s timeout for ScraperAPI
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const fetchOptions = { signal: controller.signal };

    fetch(targetUrl, fetchOptions)
      .then((response) => {
        clearTimeout(timeoutId);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        return response.text();
      })
      .then((html) => {
        const startPattern = `<script id="__NEXT_DATA__" type="application/json">`;
        const endPattern = "</script>";
        const jsonString = extractInnerText(html, startPattern, endPattern);

        if (!jsonString) {
          throw new Error("Could not find __NEXT_DATA__ in HTML response");
        }

        const json = JSON.parse(jsonString);
        resolve({ status: "success", ...json });
      })
      .catch((e) => {
        clearTimeout(timeoutId);
        reject({
          status: "error",
          data: { url },
          message: e.message || "Unknown error occurred",
        });
      });
  });
}

/**
 * Extracts all cruise lines and their ships from CruiseCritic
 * @returns {Promise<Array>} Promise resolving to array of cruise line objects with ships
 * @throws {Object} Error object if extraction fails
 */
function extractCruiselines() {
  return new Promise((resolve, reject) => {
    const url = `${BASE_URL}/cruise-ships/`;

    extractJSON(url)
      .then((json) => {
        const apolloState = json?.props?.pageProps?.apolloState;
        if (!apolloState || !apolloState.ROOT_QUERY?.cruiselines) {
          throw new Error("Invalid data structure in response");
        }

        const cruiselineRefs =
          apolloState.ROOT_QUERY.cruiselines.map((r) => r.__ref);

        const cruiselines = [];
        const seenNames = new Set();

        for (const cruiselineRef of cruiselineRefs) {
          const cruiselineSource = apolloState[cruiselineRef];
          if (!cruiselineSource) continue;

          const cruiseline = {
            name: cruiselineSource.name,
            slug: cruiselineSource.slug,
            ships: [],
          };

          const cruiselineShipRefs = (cruiselineSource.ships || []).map(
            (r) => r.__ref
          );
          for (const cruiselineShipRef of cruiselineShipRefs) {
            const shipSource = apolloState[cruiselineShipRef];
            if (!shipSource) continue;

            const ship = {
              name: shipSource.name,
              slug: shipSource?.slug || null,
              review_count: 0,
            };
            cruiseline.ships.push(ship);
          }

          // Deduplicate cruise lines by name
          if (!seenNames.has(cruiseline.name)) {
            seenNames.add(cruiseline.name);
            cruiselines.push(cruiseline);
          }
        }

        resolve(cruiselines);
      })
      .catch((e) => {
        reject(e);
      });
  });
}

/**
 * Extracts all ships from a cruise line's comparison page
 * @param {string} cruiselineSlug - The cruise line slug (URL-friendly identifier)
 * @returns {Promise<Array>} Promise resolving to array of ship objects with slugs
 * @throws {Object} Error object if extraction fails
 */
function extractCruiselineShips(cruiselineSlug) {
  if (!cruiselineSlug) {
    return Promise.reject({
      status: "error",
      message: "Cruise line slug is required",
    });
  }

  return new Promise((resolve, reject) => {
    extractJSON(`${BASE_URL}/cruise/${cruiselineSlug}`)
      .then((json) => {
        const apolloState = json?.props?.pageProps?.apolloState;

        if (!apolloState) {
          reject({ error: "Invalid response structure", slug: cruiselineSlug });
          return;
        }

        // Find all Ships: entries in apolloState
        const ships = [];
        for (const key in apolloState) {
          if (key.startsWith("Ships:")) {
            const ship = apolloState[key];
            if (ship.slug) {
              ships.push({
                slug: ship.slug,
                name: ship.name,
                id: ship.id,
              });
            }
          }
        }

        resolve(ships);
      })
      .catch((e) => {
        reject({ ...e, slug: cruiselineSlug });
      });
  });
}

/**
 * Extracts cruise line overview information including ships and Q&A
 * @param {string} cruiselineSlug - The cruise line slug (URL-friendly identifier)
 * @returns {Promise<Object>} Promise resolving to cruise line overview data
 * @throws {Object} Error object if extraction fails
 */
function extractCruiselineOverview(cruiselineSlug) {
  if (!cruiselineSlug) {
    return Promise.reject({
      status: "error",
      message: "Cruise line slug is required",
    });
  }

  return new Promise((resolve, reject) => {
    extractJSON(
      `${BASE_URL}/find-a-cruise/cruise-line-${cruiselineSlug}`
    )
      .then((json) => {
        const apolloState = json?.props?.pageProps?.apolloState;
        const queryParams = json?.props?.pageProps?.queryParams;

        if (!apolloState || !queryParams?.cruiseline?.[0]) {
          reject({ error: "Invalid response structure", slug: cruiselineSlug });
          return;
        }

        const cruiseRef = `CruiseLines:${queryParams.cruiseline[0]}`;
        const remoteCompanyInfo = apolloState[cruiseRef];

        if (!remoteCompanyInfo) {
          reject({ error: "Cruise line not found", slug: cruiselineSlug });
          return;
        }

        // Find snippets key dynamically
        let snippetRef = null;
        for (const key in remoteCompanyInfo) {
          if (key.indexOf("snippets({") > -1) {
            snippetRef = key;
            break;
          }
        }

        if (!snippetRef || !remoteCompanyInfo[snippetRef]) {
          resolve({ error: "No snippets found", slug: cruiselineSlug, ...json });
          return;
        }

        const snippets = remoteCompanyInfo[snippetRef];
        const companyInfo = {
          slug: cruiselineSlug,
          updated_at: new Date().getTime(),
          intro: (snippets.intro || []).map((intro) => intro.answerMarkdown),
          questions: (snippets.questionsAnswers || []).map((qa) => ({
            question: qa.question,
            analytics_target: qa.analyticsTarget,
            answer: qa.answerMarkdown,
            featured: qa.featured,
          })),
          ships: [],
        };

        const shipRefs = (remoteCompanyInfo.ships || []).map((sh) => sh.__ref);
        for (const shipRef of shipRefs) {
          const remoteShipInfo = apolloState[shipRef];
          if (!remoteShipInfo) continue;

          companyInfo.ships.push({
            slug: remoteShipInfo.slug,
            seo_name: remoteShipInfo.seoName,
            reviews_found: remoteShipInfo.total_member_reviews,
            average_rating: remoteShipInfo.average_member_rating,
          });
        }

        resolve(companyInfo);
      })
      .catch((e) => {
        reject({ ...e, slug: cruiselineSlug });
      });
  });
}

/**
 * Extracts ship overview information
 * @param {string} cruiselineSlug - The cruise line slug
 * @param {string} shipSlug - The ship slug
 * @returns {Promise<Object>} Promise resolving to ship overview data
 * @throws {Object} Error object if extraction fails
 */
function extractShipOverview(cruiselineSlug, shipSlug) {
  if (!cruiselineSlug || !shipSlug) {
    return Promise.reject({
      status: "error",
      message: "Both cruise line slug and ship slug are required",
    });
  }

  return new Promise((resolve, reject) => {
    extractJSON(
      `${BASE_URL}/cruise/${cruiselineSlug}/${shipSlug}`
    )
      .then((json) => {
        resolve(parseShipOverview(json));
      })
      .catch((e) => {
        reject({ ...e, cruiselineSlug, shipSlug });
      });
  });
}

/**
 * Extracts ship editor reviews for specific sections (overview, dining, activities, cabins)
 * @param {string} cruiselineSlug - The cruise line slug
 * @param {string} shipSlug - The ship slug
 * @param {string} what - Section to extract ("", "overview", "dining", "activities", "cabins")
 * @returns {Promise<Object>} Promise resolving to section-specific data
 * @throws {Object} Error object if extraction fails
 */
function extractShipEditorReview(cruiselineSlug, shipSlug, what = "") {
  if (!cruiselineSlug || !shipSlug) {
    return Promise.reject({
      status: "error",
      message: "Both cruise line slug and ship slug are required",
    });
  }

  const validSections = ["", "overview", "dining", "activities", "cabins"];
  if (!validSections.includes(what)) {
    return Promise.reject({
      status: "error",
      message: `Invalid section. Must be one of: ${validSections.join(", ")}`,
    });
  }

  return new Promise((resolve, reject) => {
    const urlPath = what ? `/${what}` : "";
    extractJSON(
      `${BASE_URL}/cruise/${cruiselineSlug}/${shipSlug}${urlPath}`
    )
      .then((json) => {
        switch (what) {
          case "":
          case "overview":
            resolve(parseShipOverview(json));
            break;
          case "dining":
            resolve(parseDining(json));
            break;
          case "activities":
            resolve(parseActivities(json));
            break;
          case "cabins":
            resolve(parseCabins(json));
            break;
          default:
            reject({
              status: "error",
              message: "Invalid section specified",
            });
        }
      })
      .catch((e) => {
        reject({ ...e, cruiselineSlug, shipSlug, section: what });
      });
  });
}

/**
 * Extracts user reviews for a specific ship with pagination
 * @param {string} cruiselineSlug - The cruise line slug
 * @param {string} shipSlug - The ship slug
 * @param {number} page - Page number (default: 1)
 * @returns {Promise<Object>} Promise resolving to reviews data with pagination info
 * @throws {Object} Error object if extraction fails
 */
function extractShipReviews(cruiselineSlug, shipSlug, page = 1) {
  if (!cruiselineSlug || !shipSlug) {
    return Promise.reject({
      status: "error",
      message: "Both cruise line slug and ship slug are required",
    });
  }

  if (page < 1 || !Number.isInteger(page)) {
    return Promise.reject({
      status: "error",
      message: "Page must be a positive integer",
    });
  }

  return new Promise((resolve, reject) => {
    extractJSON(
      `${BASE_URL}/cruise/${cruiselineSlug}/${shipSlug}/reviews?page=${page}`
    )
      .then((json) => {
        const data = json?.props?.pageProps?.data;
        if (!data) {
          throw new Error("Invalid response structure");
        }

        const totalReviews = data.totalResults || 0;
        const reviews = data.results || [];

        resolve({
          slug: shipSlug,
          page,
          total: totalReviews,
          results: reviews.map((r) => ({
            review: r.review,
            user: r.user,
            ship: r.ship,
            departure_port: r.departurePort,
            helpful_votes: r.helpfulVotes,
            images: r.images,
          })),
        });
      })
      .catch((e) => {
        // Handle 400 errors as empty results (no more pages)
        if (e.message && e.message.includes("HTTP 400")) {
          resolve({ slug: shipSlug, page, total: 0, results: [] });
        } else {
          reject({ ...e, cruiselineSlug, shipSlug, page });
        }
      });
  });
}

/**
 * Extracts reviews for a cruise using simplified slug with pagination
 * @param {string} slug - The cruise slug
 * @param {number} page - Page number (default: 1)
 * @returns {Promise<Object>} Promise resolving to reviews data
 * @throws {Object} Error object if extraction fails
 */
function extractReviews(slug, page = 1) {
  if (!slug) {
    return Promise.reject({
      status: "error",
      message: "Slug is required",
    });
  }

  if (page < 1 || !Number.isInteger(page)) {
    return Promise.reject({
      status: "error",
      message: "Page must be a positive integer",
    });
  }

  return new Promise((resolve, reject) => {
    extractJSON(`${BASE_URL}/cruise/${slug}/reviews?page=${page}`)
      .then((json) => {
        const data = json?.props?.pageProps?.data;
        if (!data) {
          throw new Error("Invalid response structure");
        }

        const totalReviews = data.totalResults || 0;
        const reviews = data.results || [];

        resolve({
          slug,
          page,
          total: totalReviews,
          results: reviews,
        });
      })
      .catch((e) => {
        reject({ ...e, slug, page });
      });
  });
}

/**
 * Extracts text content between two patterns in a string
 * @param {string} inputString - The input string to search
 * @param {string} startPattern - The starting pattern
 * @param {string} endPattern - The ending pattern
 * @returns {string|undefined} The extracted text or undefined if not found
 */
function extractInnerText(inputString, startPattern, endPattern) {
  const regex = new RegExp(
    `${escapeRegExp(startPattern)}(.*?)${escapeRegExp(endPattern)}`,
    "s"
  );
  const match = regex.exec(inputString);
  return match ? match[1] : undefined;
}

/**
 * Escapes special regex characters in a string
 * @param {string} string - The string to escape
 * @returns {string} Escaped string safe for use in regex
 */
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parses ship overview data from flattened JSON
 * @param {Object} json - The JSON data from CruiseCritic
 * @returns {Object} Parsed ship overview data
 */
function parseShipOverview(json) {
  const retval = {
    cruiseline: "",
    name: "",
    imageUrl: "",
    review: "",
    intro: "",
    pros: "",
    cons: "",
    bottomLine: "",
    passengers: "",
    passengerCapacity: "",
    totalCrew: "",
    maidenDate: "",
    totalShoreExcursions: "",
    inclusions: "",
    exclusions: "",
    dressCodes: "",
    destinations: [],
    ports: [],
    departurePorts: [],
  };

  const flatJson = flatten(json);

  for (const key in flatJson) {
    const value = flatJson[key];
    if (value === null || value === undefined) continue;

    if (key.includes("intro") && key.includes("text")) {
      retval.intro = value;
    } else if (key.includes("overview") && key.includes("text")) {
      retval.review += `${value}\n`;
    } else if (key.includes("fellow_passengers") && key.includes("text")) {
      retval.passengers += `${value}\n`;
    } else if (key.includes("review_highlights") && key.includes("pros")) {
      retval.pros += `${value}\n`;
    } else if (key.includes("review_highlights") && key.includes("cons")) {
      retval.cons += `${value}\n`;
    } else if (key.includes("review_highlights") && key.includes("bottom_line")) {
      retval.bottomLine += `${value}\n`;
    } else if (key.includes("passengerCapacity")) {
      retval.passengerCapacity += `${value}\n`;
    } else if (key.includes("totalCrew")) {
      retval.totalCrew += `${value}\n`;
    } else if (key.includes("maidenDate")) {
      retval.maidenDate += `${value}\n`;
    } else if (key.includes("totalShoreExcursions")) {
      retval.totalShoreExcursions += `${value}\n`;
    } else if (key.includes("inclusions") && key.includes("item")) {
      retval.inclusions += `${value}\n`;
    } else if (key.includes("exclusions") && key.includes("item")) {
      retval.exclusions += `${value}\n`;
    } else if (key.includes("dress_codes") && key.includes("text")) {
      retval.dressCodes += `${value}\n`;
    } else if (key.includes("Destinations:") && key.includes("naturalSeoName")) {
      retval.destinations.push(value);
    } else if (
      key.includes("Ports:") &&
      !key.includes("Departure") &&
      key.includes("name") &&
      !key.includes("__typename")
    ) {
      retval.ports.push(value);
    } else if (
      key.includes("DeparturePorts:") &&
      key.includes("name") &&
      !key.includes("__typename")
    ) {
      retval.departurePorts.push(value);
    } else if (key.includes("story.content.ship.name")) {
      retval.name = value;
    } else if (key.includes("CruiseLines:") && key.includes(".name")) {
      retval.cruiseline = value;
    } else if (
      key.includes("props.pageProps.story.content.ship.content.assets.0.asset.filename")
    ) {
      retval.imageUrl = value;
    }
  }

  // Join arrays and trim all strings
  retval.destinations = retval.destinations.join(",");
  retval.ports = retval.ports.join(",");
  retval.departurePorts = retval.departurePorts.join(",");

  for (const key in retval) {
    if (typeof retval[key] === "string") {
      retval[key] = retval[key].trim();
    }
  }

  return retval;
}

/**
 * Parses dining information from flattened JSON
 * @param {Object} json - The JSON data from CruiseCritic
 * @returns {Object} Parsed dining data with review and restaurants
 */
function parseDining(json) {
  const retval = {
    review: "",
    restaurants: "",
  };

  const flatJson = flatten(json);
  const titles = [];
  const subtitles = [];

  for (const key in flatJson) {
    const value = flatJson[key];
    if (value === null || value === undefined) continue;

    if (key.includes("story") && key.includes("body") && key.includes(".text")) {
      retval.review += `${value}\n`;
    } else if (key.includes("restaurants") && key.includes(".title")) {
      titles.push(value);
    } else if (key.includes("restaurants") && key.includes(".subtitle")) {
      subtitles.push(value);
    }
  }

  const restaurants = [];
  for (let i = 0; i < titles.length; i++) {
    const subtitle = subtitles[i] || "";
    restaurants.push(`${titles[i]} - ${subtitle}`.trim());
  }
  retval.restaurants = restaurants.join(",");

  for (const key in retval) {
    if (typeof retval[key] === "string") {
      retval[key] = retval[key].trim();
    }
  }

  return retval;
}

/**
 * Parses activities information from flattened JSON
 * @param {Object} json - The JSON data from CruiseCritic
 * @returns {Object} Parsed activities data with review and activities list
 */
function parseActivities(json) {
  const retval = {
    review: "",
    activities: "",
  };

  const flatJson = flatten(json);
  const activities = [];

  for (const key in flatJson) {
    const value = flatJson[key];
    if (value === null || value === undefined) continue;

    if (key.includes("story") && key.includes("body") && key.includes(".text")) {
      retval.review += `${value}\n`;
    } else if (
      key.includes("activities_and_entertainment") &&
      key.includes(".title")
    ) {
      activities.push(value);
    }
  }

  retval.activities = activities.join(",");

  for (const key in retval) {
    if (typeof retval[key] === "string") {
      retval[key] = retval[key].trim();
    }
  }

  return retval;
}

/**
 * Parses cabin information from flattened JSON
 * @param {Object} json - The JSON data from CruiseCritic
 * @returns {Object} Parsed cabins data with review
 */
function parseCabins(json) {
  const retval = {
    review: "",
  };

  const flatJson = flatten(json);
  let intro = "";

  for (const key in flatJson) {
    const value = flatJson[key];
    if (value === null || value === undefined) continue;

    if (
      key.includes("story") &&
      key.includes("body") &&
      (key.includes("0.text") || key.includes("1.text")) &&
      !key.includes("intro")
    ) {
      retval.review += `${value}\n`;
    } else if (
      key.includes("story") &&
      key.includes("body") &&
      (key.includes("0.text") || key.includes("1.text")) &&
      key.includes("intro")
    ) {
      intro += `${value}\n`;
    }
  }

  retval.review = intro + retval.review;

  for (const key in retval) {
    if (typeof retval[key] === "string") {
      retval[key] = retval[key].trim();
    }
  }

  return retval;
}

export {
  extractCruiselines,
  extractCruiselineShips,
  extractReviews,
  extractShipReviews,
  extractCruiselineOverview,
  extractShipOverview,
  extractShipEditorReview,
  extractJSON,
};
