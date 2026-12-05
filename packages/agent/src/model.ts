import { createNeon } from "@neon/ai-sdk-provider"
import type { LanguageModel } from "ai"

// All model calls go through the Neon AI Gateway. Swapping providers means
// changing this file only; everything else takes a LanguageModel.
let neon: ReturnType<typeof createNeon> | undefined

export const DEFAULT_MODEL = () => process.env.DEFAULT_MODEL || "gpt-5-4-nano"
export const ROUTER_MODEL = () => process.env.ROUTER_MODEL || "claude-haiku-5-5"
// Places clicks once a turn is working a screen. gpt-5-4-nano lands 50-100px
// off on a 1280x800 screenshot; mini and up are within a few pixels.
export const SCREEN_MODEL = () => process.env.SCREEN_MODEL || "gpt-5-4-mini"
// Takes a turn the bot's own model never started (provider down, rate limited).
// Another provider on purpose. BACKUP_MODEL="" turns it off.
export const BACKUP_MODEL = () => process.env.BACKUP_MODEL ?? "claude-haiku-5-5"

// The models a turn tries, in order
export function modelChain(id?: string | null): string[] {
  return [...new Set([id || DEFAULT_MODEL(), BACKUP_MODEL()].filter(Boolean))]
}

export function languageModel(id?: string | null): LanguageModel {
  neon ??= createNeon({
    baseURL: process.env.NEON_AI_GATEWAY_BASE_URL,
    apiKey: process.env.NEON_AI_GATEWAY_TOKEN,
  })
  // Claude's adapter drops image file-data inside tool results. image-data is shown.
  return withToolImages(neon(id || DEFAULT_MODEL()))
}

type ContentPart = {
  type?: string
  mediaType?: string
  data?: unknown
  output?: { type?: string; value?: ContentPart[] }
}

// The AI SDK turns a tool image into file-data before this v3 model sees it.
function withToolImages<T extends object>(model: T): T {
  return new Proxy(model, {
    get(target, prop, receiver) {
      if (prop !== "doGenerate" && prop !== "doStream") return Reflect.get(target, prop, receiver)
      const method = Reflect.get(target, prop, receiver) as (options: { prompt: unknown }) => unknown
      return (options: { prompt: unknown }) => method.call(target, { ...options, prompt: rewriteToolImages(options.prompt) })
    },
  })
}

function rewriteToolImages(prompt: unknown): unknown {
  if (!Array.isArray(prompt)) return prompt
  return prompt.map((message) => {
    if (!message || typeof message !== "object" || message.role !== "tool" || !Array.isArray(message.content)) return message
    return {
      ...message,
      content: message.content.map((part: ContentPart) => {
        if (part?.type !== "tool-result" || part.output?.type !== "content" || !Array.isArray(part.output.value)) return part
        return {
          ...part,
          output: {
            ...part.output,
            value: part.output.value.map((item) =>
              item?.type === "file-data" && typeof item.mediaType === "string" && item.mediaType.startsWith("image/") && typeof item.data === "string"
                ? { type: "image-data", mediaType: item.mediaType === "image/*" ? "image/jpeg" : item.mediaType, data: item.data }
                : item,
            ),
          },
        }
      }),
    }
  })
}
