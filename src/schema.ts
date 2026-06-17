/**
 * schema.ts
 * ─────────────────────────────────────────────────────────────
 * Defines the fixed JSON output schema that every scrape job
 * must conform to, regardless of the target website.
 *
 * Edit the inner fields to add / remove data points.
 * The top-level envelope (url, scrapedAt, status, error) is
 * always preserved so downstream consumers can rely on it.
 * ─────────────────────────────────────────────────────────────
 */

import { z } from "zod";

// ── Page-level metadata ───────────────────────────────────────
export const PageMetaSchema = z.object({
  title: z.string().describe("Page <title> text"),
  description: z.string().optional().describe("Meta description if present"),
  language: z.string().optional().describe("Detected page language, e.g. 'en'"),
});

// ── Generic content block ─────────────────────────────────────
export const ContentBlockSchema = z.object({
  heading: z.string().optional().describe("Section heading if present"),
  body: z.string().describe("Main paragraph / body text of the section"),
});

// ── Link ─────────────────────────────────────────────────────
export const LinkSchema = z.object({
  text: z.string().describe("Anchor link text"),
  href: z.string().describe("Absolute or relative URL"),
});

// ── Product (optional — populated only on e-commerce pages) ──
export const ProductSchema = z.object({
  name: z.string(),
  price: z.string().optional(),
  currency: z.string().optional(),
  rating: z.string().optional(),
  availability: z.string().optional(),
  imageUrl: z.string().optional(),
});

// ── Article / Blog post ───────────────────────────────────────
export const ArticleSchema = z.object({
  headline: z.string(),
  author: z.string().optional(),
  publishedAt: z.string().optional(),
  summary: z.string().optional(),
});

// ── Core extracted data (what Stagehand pulls from the page) ──
export const ExtractedDataSchema = z.object({
  meta: PageMetaSchema.optional(),
  mainHeading: z.string().optional().describe("H1 of the page"),
  contentBlocks: z
    .array(ContentBlockSchema)
    .optional()
    .describe("Key text sections on the page"),
  products: z
    .array(ProductSchema)
    .optional()
    .describe("Products found (e-commerce pages)"),
  articles: z
    .array(ArticleSchema)
    .optional()
    .describe("Articles / posts found (news / blog pages)"),
  importantLinks: z
    .array(LinkSchema)
    .optional()
    .describe("Primary navigation or CTA links"),
  contactInfo: z
    .object({
      email: z.string().optional(),
      phone: z.string().optional(),
      address: z.string().optional(),
    })
    .optional(),
  customFields: z
    .record(z.string(), z.any())
    .optional()
    .describe("Any additional structured data found on the page"),
});

// ── Price Comparison schemas ────────────────────────────────────
export const SearchResultItemSchema = z.object({
  name: z.string().nullable().optional().describe("The name of the product"),
  price: z.number().nullable().optional().describe("The numerical price of the product"),
  currency: z.string().nullable().optional().describe("The currency symbol (e.g., $, ₹)"),
  url: z.string().nullable().optional().describe("The URL or relative link to the product"),
});

export const PriceComparisonSchema = z.object({
  site: z.string().optional().describe("The name of the e-commerce website"),
  products: z.array(SearchResultItemSchema).optional().describe("Top 3 to 5 matching products found on the search page"),
});

// ── Top-level scrape result (one per URL) ────────────────────
export const ScrapeResultSchema = z.object({
  url: z.string().describe("The URL that was scraped"),
  scrapedAt: z.string().describe("ISO-8601 timestamp"),
  status: z.enum(["success", "partial", "error"]),
  error: z.string().optional().describe("Error message if status is error"),
  durationMs: z.number().describe("Time taken in milliseconds"),
  data: z.any().optional(),
});

// ── Batch output wrapping all URLs ───────────────────────────
export const BatchScrapeOutputSchema = z.object({
  batchId: z.string().describe("Unique ID for this batch run"),
  startedAt: z.string().describe("ISO-8601 timestamp of batch start"),
  completedAt: z.string().describe("ISO-8601 timestamp of batch end"),
  totalUrls: z.number(),
  successful: z.number(),
  failed: z.number(),
  results: z.array(ScrapeResultSchema),
});

// ── TypeScript types derived from schemas ────────────────────
export type PageMeta = z.infer<typeof PageMetaSchema>;
export type ExtractedData = z.infer<typeof ExtractedDataSchema>;
export type SearchResultItem = z.infer<typeof SearchResultItemSchema>;
export type PriceComparisonData = z.infer<typeof PriceComparisonSchema>;
export type ScrapeResult = z.infer<typeof ScrapeResultSchema>;
export type BatchScrapeOutput = z.infer<typeof BatchScrapeOutputSchema>;