/**
 * ollamaClient.ts
 * ─────────────────────────────────────────────────────────────
 * Custom Stagehand LLM client that routes all inference through
 * a local Ollama instance (OpenAI-compatible /v1 endpoint).
 *
 * Stagehand requires structured-output support. Make sure your
 * Ollama model supports it (qwen2.5, llama3.1, mistral work well).
 * ─────────────────────────────────────────────────────────────
 */

import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export interface OllamaClientOptions {
  modelName: string;
  baseURL?: string;
  /** Temperature for extraction tasks (default: 0 for determinism) */
  temperature?: number;
}

export class OllamaLLMClient {
  private client: OpenAI;
  public modelName: string;
  private temperature: number;

  constructor(options: OllamaClientOptions) {
    this.modelName = options.modelName;
    this.temperature = options.temperature ?? 0;

    this.client = new OpenAI({
      apiKey: "ollama", // Ollama ignores the key but OpenAI SDK requires one
      baseURL: options.baseURL ?? "http://localhost:11434/v1",
    });
  }

  /**
   * Core method called by Stagehand for act / extract / observe.
   * We forward requests to Ollama via the OpenAI-compatible API.
   */
  async createChatCompletion(params: {
    messages: ChatCompletionMessageParam[];
    response_model?: { name: string; schema: Record<string, unknown> };
    tools?: ChatCompletionTool[];
    tool_choice?: string;
    temperature?: number;
    top_p?: number;
    frequency_penalty?: number;
    presence_penalty?: number;
    image?: { type: "base64"; media_type: string; data: string };
  }) {
    const messages: ChatCompletionMessageParam[] = [...params.messages];

    // Attach image to last user message if provided
    if (params.image) {
      const last = messages[messages.length - 1];
      if (last.role === "user" && typeof last.content === "string") {
        messages[messages.length - 1] = {
          role: "user",
          content: [
            { type: "text", text: last.content },
            {
              type: "image_url",
              image_url: {
                url: `data:${params.image.media_type};base64,${params.image.data}`,
              },
            },
          ],
        };
      }
    }

    // Build request — use JSON mode when a response schema is given
    const requestParams: Parameters<typeof this.client.chat.completions.create>[0] = {
      model: this.modelName,
      messages,
      temperature: params.temperature ?? this.temperature,
      top_p: params.top_p,
      frequency_penalty: params.frequency_penalty,
      presence_penalty: params.presence_penalty,
    };

    // Structured output via JSON schema (Ollama ≥ 0.5 supports this)
    if (params.response_model) {
      (requestParams as any).response_format = {
        type: "json_schema",
        json_schema: {
          name: params.response_model.name,
          schema: params.response_model.schema,
          strict: true,
        },
      };
    } else if (params.tools && params.tools.length > 0) {
      requestParams.tools = params.tools;
      requestParams.tool_choice = (params.tool_choice as any) ?? "auto";
    }

    const response = await this.client.chat.completions.create(requestParams);

    return response;
  }
}