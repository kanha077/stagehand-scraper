/**
 * scraper.ts
 * ─────────────────────────────────────────────────────────────
 * Single-URL scraper that wires together:
 *   • Scrapfly Cloud Browser  (stealth CDP endpoint)
 *   • Stagehand               (AI browser automation)
 *   • Ollama local LLM        (via OpenAI-compatible API)
 *   • Fixed JSON output       (defined in schema.ts)
 * ─────────────────────────────────────────────────────────────
 */

import { Stagehand, CustomOpenAIClient } from "@browserbasehq/stagehand";
import OpenAI from "openai";
import { z } from "zod";
import {
  ExtractedDataSchema,
  ScrapeResult,
  ExtractedData,
} from "./schema.js";

// ── Scrapfly CDP URL builder ──────────────────────────────────
function buildScrapflyCdpUrl(apiKey: string, proxyPool: string): string {
  // Scrapfly Cloud Browser WebSocket endpoint
  const base = "wss://browser.scrapfly.io";
  const params = new URLSearchParams({
    api_key: apiKey,
    proxy_pool: proxyPool,
    os: "linux",
    js: "true",
    asp: "true", // Enable Anti-Scraping Protection to bypass captchas
    country: "in", // Set proxy country to India for better geo-unblocking
  });
  return `${base}?${params.toString()}`;
}

// ── Config passed to each scrape call ─────────────────────────
export interface ScraperConfig {
  scrapflyApiKey: string;
  proxyPool: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  timeoutMs: number;
  headless: boolean;
}

// ── Main per-URL scrape function ─────────────────────────────
export async function scrapeUrl(
  url: string,
  config: ScraperConfig,
  schema: z.ZodTypeAny = ExtractedDataSchema,
  instruction?: string
): Promise<ScrapeResult> {
  const start = Date.now();

  try {
    // Create Ollama-backed OpenAI client
    const ollamaClient = new OpenAI({
      apiKey: "ollama",
      baseURL: config.ollamaBaseUrl,
    });

    // Initialise Stagehand entirely locally (No Scrapfly!)
    const stagehand = new Stagehand({
      env: "LOCAL",
      localBrowserLaunchOptions: {
        headless: config.headless,
      },
      // Wire in Ollama via the CustomOpenAI pattern
      llmClient: new CustomOpenAIClient({
        modelName: config.ollamaModel,
        client: ollamaClient,
      }),
      verbose: 1,
      domSettleTimeout: 3000,
    });

    try {
      await stagehand.init();

      const page = stagehand.context.pages()[0] || await stagehand.context.newPage();
      await page.goto(url, {
        waitUntil: "networkidle",
        timeoutMs: config.timeoutMs,
      });

      // E-commerce sites are heavily client-side rendered. 
      // Add a hard wait to ensure Javascript has finished populating the product grids.
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // ── Extract structured data using Stagehand AI ──────────
      const defaultInstruction = `
  Extract ALL available structured information from this page.
  Be thorough. For each field:
  - meta.title: the page title
  - meta.description: meta description tag content
  - meta.language: detected language code
  - mainHeading: the primary H1 heading
  - contentBlocks: up to 5 key text sections (heading + body)
  - products: if this is an e-commerce page, list products with name, price, currency, rating, availability
  - articles: if this is a news/blog page, list articles with headline, author, date, summary
  - importantLinks: navigation links and CTAs (max 10)
  - contactInfo: any email, phone, or address found
  - customFields: any other structured data not covered above

  CRITICAL: You MUST output a valid JSON object with the exact schema requested. 
  CRITICAL: ONLY extract real text and links that are visible on the page. Do NOT invent, guess, or hallucinate content. If the page is empty, or a field doesn't exist, omit the field entirely.
  DO NOT return {"extraction": "null"}. Return an empty object {} or omit fields if data is missing, but you MUST provide the root extraction object.
  `;

      const extractedData = await stagehand.extract(
        instruction || defaultInstruction,
        schema
      );

      // Validate against our Zod schema
      const parsed = schema.safeParse(extractedData);

      await stagehand.close();

      return {
        url,
        scrapedAt: new Date().toISOString(),
        status: parsed.success ? "success" : "partial",
        durationMs: Date.now() - start,
        data: parsed.success
          ? parsed.data
          : (extractedData as any),
        error: parsed.success
          ? undefined
          : `Schema validation warning: ${parsed.error.message.slice(0, 200)}`,
      };
    } catch (innerErr) {
      await stagehand.close().catch(() => {});
      throw innerErr;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      url,
      scrapedAt: new Date().toISOString(),
      status: "error",
      durationMs: Date.now() - start,
      error: message,
    };
  }
}