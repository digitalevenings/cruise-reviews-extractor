# Cruise Reviews Extractor

A Node.js scraper that extracts comprehensive cruise ship information and editor reviews from cruise review websites. Scrapes ~900 ships across all major cruise lines, including detailed reviews for overview, dining, activities, and cabins sections.

> 💡 **New to web scraping?** This project uses [ScraperAPI](https://www.scraperapi.com/?fp_ref=scrapeall) to handle proxy rotation, CAPTCHAs, and browser automation. Get **5,000 free API calls** to get started! (Referral link - supports this project 🙏)

## ⚠️ Legal Disclaimer

**This tool is provided for educational and research purposes only.** By using this scraper, you acknowledge and agree to:

- ✅ Comply with target website's Terms of Service and robots.txt
- ✅ Use reasonable rate limiting to avoid impacting servers
- ✅ Not use scraped data for commercial purposes without explicit permission from the content owner
- ✅ Take full responsibility for your use of this tool and any consequences

**Important:** Web scraping may violate website terms of service and applicable laws depending on your jurisdiction and use case. Users are **solely responsible** for ensuring their use complies with all applicable laws, regulations, and website policies. The authors of this tool assume **no liability** for any misuse, legal issues, or damages arising from the use of this software.

**For responsible use:** Always respect website owners' rights, use appropriate rate limiting, and consider reaching out to websites for official API access when available.

## Features

- ✅ Scrapes all cruise lines and their ships automatically
- ✅ Extracts editor reviews for 4 sections per ship (overview, dining, activities, cabins)
- ✅ Supports both **JSONL** and **CSV** output formats
- ✅ Built-in caching and resume capability
- ✅ Concurrent scraping with configurable workers
- ✅ Rate limiting protection with configurable delays
- ✅ Comprehensive error handling and reporting
- ✅ Progress tracking and detailed run reports
- ✅ Uses ScraperAPI to bypass anti-bot protections

## Prerequisites

- Node.js (v16 or higher)
- A [ScraperAPI](https://www.scraperapi.com/?fp_ref=scrapeall) account (free tier works - 5,000 API calls/month)

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd cruise-reviews-extractor
```

2. Install dependencies:
```bash
npm install
```

3. Configure your environment:
```bash
cp .env.example .env
```

4. Edit `.env` and add your ScraperAPI key:
```bash
SCRAPERAPI_KEY=your_api_key_here
```

## Configuration

Edit your `.env` file to customize the scraper:

```bash
# Your ScraperAPI key
SCRAPERAPI_KEY=your_api_key_here

# Number of concurrent workers (recommended: 3-5 to avoid rate limiting)
# Note: Each ship makes 4 concurrent requests, so total = THREADS * 4
SCRAPERAPI_MAX_THREADS=3

# Delay in milliseconds between processing each ship (optional)
# Recommended: 200-500ms to avoid 429 rate limiting errors
SCRAPERAPI_DELAY_MS=300
```

### Recommended Settings

**Conservative (avoid rate limits):**
```bash
SCRAPERAPI_MAX_THREADS=3
SCRAPERAPI_DELAY_MS=300
```

**Balanced:**
```bash
SCRAPERAPI_MAX_THREADS=5
SCRAPERAPI_DELAY_MS=200
```

**Aggressive (faster, but may hit rate limits):**
```bash
SCRAPERAPI_MAX_THREADS=10
SCRAPERAPI_DELAY_MS=100
```

## Usage

### Basic Commands

**Start scraping (JSONL format, default):**
```bash
npm run scrape
```

**Start scraping (CSV format):**
```bash
npm run scrape:csv
```

**Start fresh (clears all cache and output):**
```bash
npm run scrape:clean
# or for CSV:
npm run scrape:csv:clean
```

### Resume Capability

The scraper automatically saves progress. If interrupted, simply run the same command again to resume:

```bash
npm run scrape
# Interrupted? Just run again:
npm run scrape
```

### Responsible Scraping

Please use this tool ethically and responsibly:

**✅ DO:**
- Use for personal research and educational purposes
- Respect rate limits (configure `SCRAPERAPI_DELAY_MS`)
- Start with conservative settings (low thread count)
- Check the target website's robots.txt before scraping
- Monitor your API usage to avoid exceeding quotas
- Consider the impact on target servers

**❌ DON'T:**
- Use for commercial purposes without explicit permission
- Overload servers with aggressive scraping
- Ignore rate limit errors (429 responses)
- Scrape during peak hours when possible
- Republish or sell scraped content
- Bypass access controls or authentication

**Best Practices:**
- Always use the delay settings (`SCRAPERAPI_DELAY_MS=300`)
- Keep concurrent workers low (`SCRAPERAPI_MAX_THREADS=3-5`)
- Run during off-peak hours when scraping large datasets
- If you need large-scale access, contact the website owner for official API access or permission

## Output

### Files Generated

```
output/
├── editor-reviews.jsonl (or .csv)  # Main output with all ship data
└── report.txt                       # Detailed run report with errors
```

### Output Format

**JSONL format** (one JSON object per line):
```json
{"cruiseline":"seabourn","ship":"seabourn-quest","editor_review":{...},"dining":{...},"activities":{...},"cabins":{...},"scraped_at":"2025-10-14T19:56:04.074Z"}
```

**CSV format:**
```csv
cruiseline,ship,editor_review,dining,activities,cabins,scraped_at
seabourn,seabourn-quest,"{""review"":""...""}","{""review"":""...""}","{""review"":""...""}","{""review"":""...""}","2025-10-14T19:56:04.074Z"
```

### Data Structure

Each ship record contains:

- `cruiseline` - Cruise line slug (e.g., "seabourn")
- `ship` - Ship slug (e.g., "seabourn-quest")
- `editor_review` - Full ship overview data (object with review, pros, cons, etc.)
- `dining` - Dining section data (`{review, restaurants}` or `null` if not available)
- `activities` - Activities section data (`{review, activities}` or `null` if not available)
- `cabins` - Cabins section data (`{review}` or `null` if not available)
- `scraped_at` - ISO timestamp

**Note:** Some ships (especially smaller/river ships) may not have separate dining/activities/cabins pages, resulting in `null` values for those fields. This is normal.

## Report

After each run, check `output/report.txt` for a detailed summary:

```
======================================================================
CRUISE REVIEWS SCRAPER - RUN REPORT
======================================================================

SUMMARY
----------------------------------------------------------------------
Total ships in database:     823
Scraped this run:            602
Failed this run:             53
Completion:                  93.6%

ERRORS (53 total)
----------------------------------------------------------------------
[45x] All sections failed: HTTP 429: Too Many Requests
  - adventures-by-disney/amaviola-adventures-by-disney
  - aida/aidacara
  ... and 35 more
```

## Troubleshooting

### Getting 429 Rate Limit Errors?

The 429 errors come from the target website's origin server, not ScraperAPI. To fix:

1. **Reduce concurrent workers** in `.env`:
   ```bash
   SCRAPERAPI_MAX_THREADS=3
   ```

2. **Add delay between ships** in `.env`:
   ```bash
   SCRAPERAPI_DELAY_MS=300
   ```

3. **Re-run the scraper** - failed ships will be retried automatically

### Scraper Hanging or Slow?

- Check your ScraperAPI quota at https://dashboard.scraperapi.com
- Reduce `SCRAPERAPI_MAX_THREADS` if you're on a free plan
- Increase `SCRAPERAPI_DELAY_MS` for more stable (but slower) scraping

### Some Ships Show All Null Fields?

This happens when all requests fail for a ship (network errors, timeouts, etc.). These ships are logged in the report and will be automatically retried on the next run.

### Need to Start Over?

Use the clean command to clear all cache and output:
```bash
npm run scrape:clean
```

## Cache Files

The scraper maintains several cache files in `.cache/`:

- `cruiselines-cache.json` - List of all cruise lines
- `cruiseline-ships-cache.json` - Ships for each cruise line
- `scraped-ships-jsonl.json` - Progress tracking for JSONL format
- `scraped-ships-csv.json` - Progress tracking for CSV format

These files enable resume capability. Delete them (or use `--clean-cache`) to start fresh.

## Architecture

```
cruise-reviews-extractor/
├── scrape-all-ships.js          # Main scraper orchestration
├── libs/
│   └── cruise-scraper.js        # Core extraction functions
├── .cache/                      # Cache files (auto-created)
├── output/                      # Output files (auto-created)
├── .env                         # Your configuration (create from .env.example)
└── package.json                 # Dependencies and scripts
```

## How It Works

1. **Fetch cruise lines** - Scrapes list of all cruise lines from the main directory page
2. **Fetch ships per cruise line** - For each cruise line, scrapes its comparison page to get all ships
3. **Scrape ship details** - For each ship, fetches 4 sections concurrently:
   - Base URL (overview/editor review)
   - Dining section (dining reviews and restaurants)
   - Activities section (activities reviews)
   - Cabins section (cabin reviews)
4. **Save data** - Streams data to output file in real-time
5. **Track progress** - Saves completed ships to cache for resume capability

## License

ISC

## Support This Project

If you find this scraper useful and are using it responsibly, please consider:

- ⭐ **Star this repository** to help others discover it
- 🔗 **Use our [ScraperAPI referral link](https://www.scraperapi.com/?fp_ref=scrapeall)** when signing up (helps maintain this project)
- 🐛 **Report issues** or contribute improvements via pull requests
- 📖 **Share knowledge** about ethical web scraping practices

**Note:** This tool is intended for educational purposes. Please use it responsibly and respect website owners' rights.

## Credits

Built with [ScraperAPI](https://www.scraperapi.com/?fp_ref=scrapeall) for reliable web scraping with automatic proxy rotation and CAPTCHA handling.
