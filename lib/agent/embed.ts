import { join } from "node:path";
import type { FeatureExtractionPipeline } from "@huggingface/transformers";

// Turns text into 384 numbers that say what it is about, so that things with the
// same meaning can be found. The model runs here: it needs no key, and the text
// does not leave the server. It knows Hindi and English. The first use downloads
// about 120 MB.
const MODEL = "Xenova/multilingual-e5-small";
const BATCH = 8;

let model: Promise<FeatureExtractionPipeline> | undefined;

function load() {
  model ??= (async () => {
    const { env, pipeline } = await import("@huggingface/transformers");
    // Vercel can only write to /tmp.
    env.cacheDir = process.env.VERCEL ? "/tmp/models" : join(process.cwd(), ".models");
    return pipeline("feature-extraction", MODEL, { dtype: "q8" });
  })();
  // Try again next time, for example after the network was down.
  model.catch(() => (model = undefined));
  return model;
}

/** Vectors as text, which is how the database takes them. */
async function embed(prefix: "query" | "passage", texts: string[]) {
  const extract = await load();
  const result: string[] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((text) => `${prefix}: ${text}`);
    const vectors = (await extract(batch, { pooling: "mean", normalize: true })).tolist() as number[][];
    for (const vector of vectors) result.push(`[${vector.map((n) => n.toFixed(5)).join()}]`);
  }
  return result;
}

export const embedTexts = (texts: string[]) => embed("passage", texts);
export const embedQuery = async (text: string) => (await embed("query", [text.slice(0, 1000)]))[0];
