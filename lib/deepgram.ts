import { fail } from "./api";

// Speech in and out. The key stays on the server.
const HOST = "https://api.in.deepgram.com";

// Nova-3 in its multilingual mode follows Hindi and English within one sentence.
// Hindi comes back in Devanagari and English in Latin letters.
const LISTEN = "/v1/listen?model=nova-3&language=multi&language_hint=hi&language_hint=en&smart_format=true";
const SPEAK = "/v2/speak?model=flux-rahul-hi&speed=1&expressivity=0&encoding=linear16&sample_rate=24000&container=none";

/** A successful answer from Deepgram, or the response that says what went wrong. */
async function call(path: string, contentType: string, body: BodyInit, signal: AbortSignal) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return { failed: fail(503, "Add DEEPGRAM_API_KEY to .env and restart Pulsar") };
  let response: Response;
  try {
    response = await fetch(HOST + path, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": contentType },
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
  } catch {
    return { failed: fail(502, "Could not reach Deepgram") };
  }
  if (response.ok) return { response };
  console.error("Deepgram error", response.status, (await response.text()).slice(0, 500));
  const { status } = response;
  return {
    failed: status === 401 || status === 403 ? fail(503, "Deepgram did not accept DEEPGRAM_API_KEY. Check it in .env")
      : status === 402 ? fail(503, "Your Deepgram credit is used up")
      : status === 429 ? fail(429, "Deepgram is busy. Try again in a moment")
      : fail(502, "Deepgram could not do this"),
  };
}

export const listen = (audio: ArrayBuffer, type: string, signal: AbortSignal) => call(LISTEN, type, audio, signal);
export const speak = (text: string, signal: AbortSignal) =>
  call(SPEAK, "application/json", JSON.stringify({ text }), signal);
