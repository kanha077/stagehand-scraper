/**
 * index.ts — Stagehand Multi-URL Web Scraper
 * ─────────────────────────────────────────────────────────────
 * Usage:
 *   ts-node src/index.ts                          # uses URLS list below
 *   ts-node src/index.ts https://example.com      # single URL from CLI
 *   ts-node src/index.ts "iPhone 15"              # product search across multiple sites
 *
 * Output: results/<batchId>.json  (fixed schema defined in schema.ts)
 * ─────────────────────────────────────────────────────────────
 */

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import * as dotenv from "dotenv";

dotenv.config();

import { scrapeUrl, ScraperConfig } from "./scraper.js";
import { BatchScrapeOutput, BatchScrapeOutputSchema, PriceComparisonSchema, ExtractedDataSchema } from "./schema.js";
import { generateSearchUrls } from "./searchEngine.js";

// ── ANSI colours (no external dep) ───────────────────────────
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  grey: "\x1b[90m",
};

function log(icon: string, msg: string, color = C.reset) {
  console.log(`${color}${icon}  ${msg}${C.reset}`);
}

// ── Default URL list (edit this or pass URLs as CLI args) ─────
const DEFAULT_URLS: string[] = [
  "https://news.ycombinator.com",
  "https://web-scraping.dev/products",
  "https://quotes.toscrape.com",
];

// ── Read config from .env ─────────────────────────────────────
function loadConfig(): ScraperConfig {
  const missing: string[] = [];
  if (!process.env.SCRAPFLY_API_KEY) missing.push("SCRAPFLY_API_KEY");

  if (missing.length) {
    console.error(
      `${C.red}✗  Missing required env vars: ${missing.join(", ")}${C.reset}`
    );
    console.error(
      `${C.grey}   Copy .env.example → .env and fill in your keys.${C.reset}`
    );
    process.exit(1);
  }

  return {
    scrapflyApiKey: process.env.SCRAPFLY_API_KEY!,
    proxyPool: process.env.SCRAPFLY_PROXY_POOL ?? "public_datacenter_pool",
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1",
    ollamaModel: process.env.OLLAMA_MODEL ?? "qwen2.5:7b",
    timeoutMs: Number(process.env.TIMEOUT_MS ?? 30_000),
    headless: process.env.HEADLESS !== "false",
  };
}

// ── Spinner helper ────────────────────────────────────────────
function spinner(msg: string) {
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const iv = setInterval(() => {
    process.stdout.write(`\r${C.cyan}${frames[i++ % frames.length]}  ${msg}${C.reset}`);
  }, 80);
  return () => {
    clearInterval(iv);
    process.stdout.write("\r" + " ".repeat(msg.length + 6) + "\r");
  };
}

// ── Batch runner ──────────────────────────────────────────────
async function runBatch(urls: string[], config: ScraperConfig, isProductSearch: boolean = false): Promise<BatchScrapeOutput> {
  const batchId = crypto.randomUUID().slice(0, 8);
  const startedAt = new Date().toISOString();

  console.log(`\n${C.bold}${C.cyan}╔══════════════════════════════════════════╗`);
  console.log(`║  Stagehand Multi-URL Scraper             ║`);
  console.log(`╚══════════════════════════════════════════╝${C.reset}\n`);
  log("🤖", `Local LLM  : ${config.ollamaModel} @ ${config.ollamaBaseUrl}`, C.grey);
  log("🌐", `Browser    : Scrapfly (${config.proxyPool})`, C.grey);
  log("🔗", `Batch ID   : ${batchId}`, C.grey);
  log("📋", `URLs       : ${urls.length}`, C.grey);
  console.log();

  const results = [];
  let successful = 0;
  let failed = 0;

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const label = `[${i + 1}/${urls.length}] ${url}`;
    const stop = spinner(label);

    let result;
    if (isProductSearch) {
      const instruction = `
      You are a price comparison assistant. Find the top 3-5 search results for the product on this page.
      Extract their name, price (as a number), currency, and URL/link.
      CRITICAL: You MUST output the actual data values as a JSON object. DO NOT output a JSON Schema definition.
      CRITICAL: ONLY extract real products that are visible on the page. Do NOT invent or guess products. If the page is empty or blocked by a captcha, return an empty array for products.
      Example of correct format: {"site": "Amazon", "products": [{"name": "item", "price": 10, "currency": "USD", "url": "/item"}]}
      `;
      result = await scrapeUrl(url, config, PriceComparisonSchema, instruction);
    } else {
      result = await scrapeUrl(url, config, ExtractedDataSchema);
    }
    
    stop();

    if (result.status === "error") {
      failed++;
      log("✗", `${url}  (${result.durationMs}ms)`, C.red);
      log(" ", result.error ?? "Unknown error", C.grey);
    } else {
      successful++;
      const statusLabel = result.status === "partial" ? "⚠ partial" : "✓";
      const color = result.status === "partial" ? C.yellow : C.green;
      log(statusLabel, `${url}  (${result.durationMs}ms)`, color);
      
      if (isProductSearch && result.data?.products) {
        log(" ", `Found ${result.data.products.length} products`, C.grey);
      } else if (!isProductSearch && result.data?.meta?.title) {
        log(" ", `"${result.data.meta.title}"`, C.grey);
      }
    }

    results.push(result);
  }

  const completedAt = new Date().toISOString();

  const batch: BatchScrapeOutput = {
    batchId,
    startedAt,
    completedAt,
    totalUrls: urls.length,
    successful,
    failed,
    results,
  };

  return batch;
}

// ── Save output ───────────────────────────────────────────────
function saveOutput(batch: BatchScrapeOutput) {
  const outDir = path.resolve("results");
  fs.mkdirSync(outDir, { recursive: true });

  const filePath = path.join(outDir, `${batch.batchId}.json`);
  fs.writeFileSync(filePath, JSON.stringify(batch, null, 2), "utf8");
  return filePath;
}

// ── Entry point ───────────────────────────────────────────────
async function main() {
  const config = loadConfig();

  const args = process.argv.slice(2);
  let urls: string[] = [];
  let isProductSearch = false;
  let productName = "";

  if (args.length === 0) {
    urls = DEFAULT_URLS;
  } else if (args.every(a => a.startsWith("http"))) {
    urls = args;
  } else {
    // Treat the joined arguments as a product name
    isProductSearch = true;
    productName = args.join(" ");
    const targets = generateSearchUrls(productName);
    urls = targets.map(t => t.url);
    console.log(`${C.bold}🔍 Searching for product: "${productName}"${C.reset}`);
  }

  const batch = await runBatch(urls, config, isProductSearch);
  const filePath = saveOutput(batch);

  // Summary
  console.log(`\n${C.bold}──── Batch Summary ────────────────────────${C.reset}`);
  log("✓", `Successful : ${batch.successful}`, C.green);
  if (batch.failed > 0) log("✗", `Failed     : ${batch.failed}`, C.red);
  log("💾", `Output     : ${filePath}`, C.cyan);

  // Display comparison results if applicable
  if (isProductSearch) {
    console.log(`\n${C.bold}🛍️  Price Comparison for "${productName}" 🛍️${C.reset}`);
    for (const res of batch.results) {
      if (res.status !== "error") {
        const siteDomain = new URL(res.url).hostname.replace("www.", "");
        console.log(`\n${C.cyan}▶ ${siteDomain}${C.reset}`);
        if (res.data?.products && res.data.products.length > 0) {
          for (const prod of res.data.products) {
            const priceStr = prod.price ? `${prod.currency ?? ""}${prod.price}` : "Price unknown";
            const nameStr = prod.name ? prod.name.slice(0, 60) : "Name unknown";
            console.log(`  - ${C.bold}${priceStr.padEnd(10)}${C.reset} | ${nameStr}...`);
          }
        } else {
          console.log(`  - ${C.yellow}No products extracted by the local model.${C.reset}`);
        }
      }
    }
  }

  console.log();
}

main().catch((err) => {
  console.error(`${C.red}Fatal error:${C.reset}`, err);
  process.exit(1);
});