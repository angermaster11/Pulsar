// What a lesson in teach mode is made of. Used by the server and the board.

export const SHAPES = ["circle", "box", "arrow", "wave", "line", "label", "atom", "wall", "source"] as const;
export const COLORS = ["white", "orange", "blue", "green", "yellow", "red"] as const;
export const MOTIONS = ["draw", "move", "pulse"] as const;

/** The board is this many units wide and high. */
export const BOARD = { width: 100, height: 60 };

/** Flat, so that a few of them can be stacked. */
export const boxHeight = (width: number) => Math.max(6.5, width * 0.3);

/** One shape. Lines, arrows and waves go from x, y to x2, y2. A moving shape goes there too. */
export type Drawing = {
  type: (typeof SHAPES)[number];
  x: number;
  y: number;
  x2: number;
  y2: number;
  size: number;
  /** How many wavelengths a wave shows. */
  waves: number;
  color: (typeof COLORS)[number];
  text: string;
  animate: (typeof MOTIONS)[number];
  /** The sentence of the narration during which it is drawn, from 1. */
  line: number;
};

export type Scene = {
  /** What to remember. Goes into the note. */
  point: string;
  narration: string;
  /** Whether the last drawing stays, faintly, or the board is wiped first. */
  board: "clear" | "keep";
  draw: Drawing[];
  /** Asked after the scene. Empty when there is none. */
  question: string;
  answer: string;
};

export type Lesson = { topic: string; scenes: Scene[] };
/** What the server sends while it plans, one JSON object per line. */
export type LessonEvent =
  | { type: "topic"; topic: string; scenes: number }
  | { type: "scene"; scene: Scene }
  /** The id under which it is kept, or why it is not. */
  | { type: "done"; id?: string; problem?: string }
  | { type: "error"; error: string };
/** A lesson in the history. It is finished when position is total. */
export type PastLesson = {
  id: string; topic: string; total: number; position: number; note_id: string | null; seen_at: string;
};
export type Verdict = { correct: boolean; reply: string; scene: Scene | null };

/** The narration in the sentences it is spoken in. */
export const sentencesOf = (text: string) => text.split(/(?<=[।.!?…]["')\]]*)\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part));

/** About how long the voice needs for a text, in milliseconds. */
export const readingTime = (text: string) => Math.max(1400, text.length * 72);

const TEACH = String.raw`(?:teach|टीच|टिच)\s*(?:mode|मोड)`;
const EXPLAIN = String.raw`(?:samjh?a+\s?(?:o|do|dijiye|dijie|de|iye|iy[ae])|समझा\s?(?:ओ|दो|दीजिए|दीजिये|दे|इए|इये))`;
const ME = /(?<!\p{L})(?:mujhe|muje|mujhko|मुझे|मुझको)(?!\p{L})/iu;
const COMMAND = /^\s*\/teach(?!\w)\s*/i;
const MODE = new RegExp(String.raw`(?<!\p{L})${TEACH}(?!\p{L})`, "iu");
const ASKED = new RegExp(String.raw`(?<![\p{L}\p{M}])${EXPLAIN}(?![\p{L}\p{M}])`, "iu");
const OFF = /(?<!\p{L})(?:band|bandh|off|exit|बंद|बन्द|ऑफ)(?!\p{L})/iu;
/** Home answers these: they are about your notes, or about what was just said. */
const FOR_HOME = /(?<!\p{L})(?:notes?|pdfs?|slides?|ppt|files?|muse|नोट|नोट्स|पीडीएफ|म्यूज़?|phir ?se|fir ?se|dobara|wapas|फिर से|फ़िर से|दोबारा|दुबारा)(?!\p{L})/iu;
/** Words that do not name a topic. */
const FILLER = /(?<![\p{L}\p{M}])(?:hey|ok|pulsar|please|plz|zara|thoda|thodi|achhe|ache|se|ko|ka|ki|ke|me|mein|baare|bare|on|start|chalu|karo|kar|do|dijiye|shuru|aur|ab|na|toh?|ye|yeh|yah|isko|ise|iska|wo|woh|usko|use|kuch|ek|topic|bhai|sir|ye wala|पल्सर|प्लीज़?|ज़रा|जरा|थोड़ा|अच्छे|से|को|का|की|के|में|बारे|ऑन|चालू|करो|कर|दो|दीजिए|शुरू|और|अब|ना|तो|ये|यह|इसको|इसे|इसका|वो|वह|उसको|उसे|कुछ|एक|टॉपिक|भाई|सर)(?![\p{L}\p{M}])/giu;

const namesTopic = (text: string) => /[\p{L}\p{N}]{2}/u.test(text.replace(FILLER, " "));

/**
 * What to teach, when a message asks for teach mode: "/teach waves", "teach mode
 * on karo", "mujhe waves samjhao". Empty when no topic is named. Null for any
 * other message.
 */
export function teachRequest(text: string): string | null {
  if (COMMAND.test(text)) return text.replace(COMMAND, "").trim();
  if (MODE.test(text)) {
    if (OFF.test(text)) return null;
    const rest = text.replace(MODE, " ").replace(ASKED, " ").replace(ME, " ");
    return namesTopic(rest) ? text.trim() : "";
  }
  if (!ME.test(text) || !ASKED.test(text) || FOR_HOME.test(text)) return null;
  return namesTopic(text.replace(ASKED, " ").replace(ME, " ")) ? text.trim() : null;
}

const word = (words: string) => new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${words})(?![\p{L}\p{M}])`, "iu");
const NO = word("no|nope|nahi|nahin|nai|mat|rehne do|नहीं|नही|मत|रहने दो|नो");
const YES = word("yes|yeah|yep|ok|okay|sure|save|haan?|ha|ji|kar ?do|kardo|हाँ|हां|हा|जी|यस|ओके|सेव|कर दो|करो|ठीक है");

/** Yes, no, or null when it is neither. */
export const yesOrNo = (text: string) => (NO.test(text) ? false : YES.test(text) ? true : null);

/** "Teach mode band karo". */
export const wantsToStop = (text: string) => MODE.test(text) && OFF.test(text);
