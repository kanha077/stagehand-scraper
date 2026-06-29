# Stagehand Multi-URL Scraper & Price Comparison Tool

A powerful, AI-driven web scraper built on top of [Stagehand](https://github.com/browserbasehq/stagehand). It uses local LLMs (via Ollama) to intelligently extract structured data from websites and can perform multi-site price comparisons for products.

## Features

- **Local LLM Powered:** Uses Ollama (e.g., `qwen2.5:7b`) for local, private, and free AI-driven DOM extraction.
- **Price Comparison Mode:** Pass a product name to automatically search across Indian e-commerce sites (currently Croma and Reliance Digital) and extract price comparisons into a clean terminal table.
- **Generic Scraping Mode:** Pass any valid URL to extract a comprehensive JSON payload containing page metadata, headings, content blocks, articles, and contact information.
- **Structured JSON Output:** Strictly enforced Zod schemas ensure all extracted data is cleanly formatted and saved in the `results/` folder.
- **Batch Scraping:** Run multiple URLs in a single batch to extract data sequentially.
- **Anti-Hallucination:** System instructions are tightly configured to prevent the LLM from inventing or guessing information on empty pages.

## Prerequisites

1. **Node.js** (v18 or higher)
2. **Ollama**: Download and install from [ollama.com](https://ollama.com).
3. **Download the AI Model**: Open your terminal and run:
   ```bash
   ollama pull qwen2.5:7b
   ```

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure Environment:**
   Copy the example environment file and create your own `.env`:
   ```bash
   cp .env.example .env
   ```
   Ensure your `.env` is configured correctly:
   ```env
   SCRAPFLY_API_KEY=your_scrapfly_api_key_here
   SCRAPFLY_PROXY_POOL=public_datacenter_pool
   OLLAMA_BASE_URL=http://localhost:11434/v1
   OLLAMA_MODEL=qwen2.5:7b
   HEADLESS=false
   TIMEOUT_MS=30000
   ```
   *(Note: Setting `HEADLESS=false` is highly recommended for e-commerce scraping so you can visually confirm the page loaded past any bot-protection.)*

## Usage

### 1. Product Price Comparison
To search for a product across multiple e-commerce websites and generate a price comparison table, simply pass the product name as an argument:

```bash
npx tsx src/index.ts "Sony WH-1000XM5"
```
*The script will automatically navigate to the target sites (configured in `src/searchEngine.ts`), wait for the products to load, and print a consolidated price table.*

### 2. Generic URL Scraping
To extract all available structured data (headings, articles, links, contact info) from a specific website, pass the absolute URL:

```bash
npx tsx src/index.ts https://news.ycombinator.com
```

### 3. Multi-URL Scraping
You can pass multiple URLs separated by a space to scrape them sequentially in a single batch:

```bash
npx tsx src/index.ts https://example.com https://quotes.toscrape.com
```

### 4. Default Scraping
Running without arguments uses the default URLs configured inside `src/index.ts`:

```bash
npx tsx src/index.ts
```

## Architecture

- **`src/index.ts`**: The main entry point, CLI argument parsing, batch runner, console UI (spinners and tables).
- **`src/scraper.ts`**: Core logic for wiring `Stagehand` with local `Ollama` via a `CustomOpenAIClient`. It executes the page navigation and extraction logic.
- **`src/schema.ts`**: Zod schemas (`ExtractedDataSchema`, `PriceComparisonSchema`) that enforce the structure of data extracted from the page.
- **`src/searchEngine.ts`**: Defines the target sites (Croma, Reliance Digital) and URL generation logic for the product comparison mode.

## Outputs

All successful and failed scrapes are logged and saved to the `results/` directory as structured JSON files named by a unique Batch ID. 

Example extracted payload structure (`results/<batchId>.json`):
```json
{
  "batchId": "6d479458",
  "startedAt": "2026-06-29T12:00:00.000Z",
  "completedAt": "2026-06-29T12:01:00.000Z",
  "totalUrls": 1,
  "successful": 1,
  "failed": 0,
  "results": [
    {
      "url": "https://news.ycombinator.com",
      "scrapedAt": "2026-06-29T12:00:30.000Z",
      "status": "success",
      "durationMs": 15000,
      "data": { ... }
    }
  ]
}
```

## Troubleshooting

- **No products extracted:** E-commerce sites are highly dynamic and aggressively block scrapers. The browser may have been intercepted by a CAPTCHA. Keep `HEADLESS=false` to debug visually.
- **Zod Schema Errors:** If you use a smaller model (like a 2B parameter model), it may hallucinate the JSON format. Stick to `qwen2.5:7b` or `llama3:8b` for reliable structured extraction.
- **Scrapfly:** While `SCRAPFLY_API_KEY` is required in `.env`, the tool currently initializes Stagehand locally (`env: "LOCAL"`). Ensure you provide a dummy string if you're not using Scrapfly features.