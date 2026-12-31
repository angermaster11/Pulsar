import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { embedQuery, embedTexts } from "./embed";
import { learner } from "./models";
import { LEARN, localDay, type Memory } from "./prompt";

// Short-term memory is one conversation. After this pause a new one starts with
// a clear head; what mattered is in long-term memory by then.
const PAUSE = 30 * 60_000;
/** New messages before the next summary: three questions and answers. */
const LEARN_AFTER = 6;
/** Messages sent along even when they are already in the summary. */
const ALWAYS_SENT = 4;
const MAX_SENT = 12;
const ASKED_TO_REMEMBER =
  /याद रख|याद कर ले|भूल जा|मत भूल|भूलना मत|yaad rakh|yaad kar le|bhool ja|bhul ja|\bremember (?!when)|\bforget (that|about|this|it)\b|\bmy name is\b|मेरा नाम/i;
const SECRET = /pass\s?word|पासवर्ड|\botp\b|\bpin\b|\bcvv\b|api[ _-]?key|secret|token|\b(sk|gsk|sb)[-_]\w{6,}|\b(?:\d[ -]?){12,19}\b/i;

type Conversation = { id: string; summary: string; learned_to: string; last_at: string };
export type Message = { role: "user" | "assistant"; content: string; created_at: string };

const COLUMNS = "id, summary, learned_to, last_at";

/** The conversation that is going on, or null after a pause. */
export async function currentConversation(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("agent_conversations").select(COLUMNS).eq("closed", false)
    .gt("last_at", new Date(Date.now() - PAUSE).toISOString())
    .order("last_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as Conversation | null;
}

export async function startConversation(supabase: SupabaseClient) {
  const { data, error } = await supabase.from("agent_conversations").insert({}).select(COLUMNS).single();
  if (error) throw error;
  return data as Conversation;
}

/** The newest messages, oldest first. */
export async function readMessages(supabase: SupabaseClient, conversationId: string, limit: number, after?: string) {
  let query = supabase
    .from("daily_ai_memory").select("role, content, created_at").eq("conversation_id", conversationId)
    .order("created_at", { ascending: false }).limit(limit);
  if (after) query = query.gt("created_at", after);
  const { data, error } = await query;
  if (error) throw error;
  return (data as Message[]).reverse();
}

/** What the model gets word for word. Older messages are in the summary. */
export async function recentMessages(supabase: SupabaseClient, conversation: Conversation) {
  const messages = await readMessages(supabase, conversation.id, MAX_SENT);
  const learnedTo = Date.parse(conversation.learned_to) || 0;
  return messages.filter(
    (message, i) => i >= messages.length - ALWAYS_SENT || Date.parse(message.created_at) > learnedTo,
  );
}

export async function saveMessage(supabase: SupabaseClient, conversationId: string, role: string, content: string) {
  const { error } = await supabase.rpc("add_agent_message", {
    p_conversation: conversationId, p_role: role, p_content: content,
  });
  if (error) throw error;
}

export async function recall(supabase: SupabaseClient, embedding: string | null, limit: number) {
  const { data, error } = await supabase.rpc("recall_memories", { p_embedding: embedding, p_limit: limit });
  if (error) throw error;
  return data as (Memory & { id: string })[];
}

/** After an answer: learns when there is enough new, or when asked to remember. */
export async function learnSometimes(supabase: SupabaseClient, conversationId: string, said: string, timezone: string) {
  await learn(supabase, conversationId, timezone, ASKED_TO_REMEMBER.test(said) ? 1 : LEARN_AFTER);
}

/** Closes conversations that have had a pause, or all. The next message starts fresh. */
export async function closeConversations(supabase: SupabaseClient, all = false) {
  let query = supabase.from("agent_conversations").update({ closed: true }).eq("closed", false);
  if (!all) query = query.lt("last_at", new Date(Date.now() - PAUSE).toISOString());
  const { data, error } = await query.select("id");
  if (error) throw error;
  return data.map(({ id }) => id as string);
}

/** Learns what is left in conversations that were closed. */
export async function learnFrom(supabase: SupabaseClient, ids: string[], timezone: string) {
  for (const id of ids) await learn(supabase, id, timezone, 2);
}

/** The key of the memory of a lesson starts with this and ends with the id of its note. */
export const LESSON = "lesson:";

/** Notes down that a topic was studied today in teach mode. */
export async function rememberLesson(supabase: SupabaseClient, noteId: string, topic: string, points: string[]) {
  const content = `The user studied "${topic}" in teach mode, where Pulsar explained it on the board: ${points.join(" ")}`.slice(0, 1200);
  const [embedding] = await embedTexts([content]);
  const { error } = await supabase.rpc("save_agent_memory", {
    p_kind: "episodic", p_key: LESSON + noteId, p_content: content, p_importance: 2, p_embedding: embedding,
  });
  if (error) throw error;
}

const Learned = z.object({
  summary: z.string(),
  memories: z.array(
    z.object({
      kind: z.enum(["entity", "semantic"]),
      key: z.string(),
      content: z.string(),
      importance: z.number().int(),
      quote: z.string(),
    }),
  ),
  forget: z.array(z.number().int()),
});

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

async function learn(supabase: SupabaseClient, conversationId: string, timezone: string, atLeast: number) {
  if (!process.env.GROQ_API_KEY) return;
  const { data: conversation, error } = await supabase
    .from("agent_conversations").select(COLUMNS).eq("id", conversationId).single();
  if (error) throw error;
  // PostgREST does not accept every form of infinity in a filter.
  const since = Date.parse(conversation.learned_to) ? conversation.learned_to : undefined;
  const messages = await readMessages(supabase, conversationId, 30, since);
  if (messages.length < atLeast) return;

  const said = messages.filter((message) => message.role === "user").map((message) => message.content);
  const known = await recall(supabase, await embedQuery(said.join("\n")).catch(() => null), 10);
  const facts = known.filter((memory) => memory.kind !== "episodic");
  const learned = await learner().withStructuredOutput(Learned, { method: "jsonSchema", name: "memory" }).invoke([
    ["system", LEARN],
    ["human", [
      `Today: ${localDay(timezone)}`,
      `Remembered:\n${facts.map((m, i) => `${i + 1}. ${m.key ? `[${m.key}] ` : ""}${m.content}`).join("\n") || "nothing"}`,
      `Summary so far: ${conversation.summary || "none"}`,
      `New messages:\n${messages.map((m) => `${m.role === "user" ? "USER" : "PULSAR"}: ${m.content.slice(0, 900)}`).join("\n")}`,
    ].join("\n\n")],
  ]);

  // Kept only when the user really said it.
  const heard = ` ${plain(said.join(" "))} `;
  const fresh = learned.memories.filter(({ content, quote, kind, key }) =>
    content.trim() && plain(quote) && heard.includes(plain(quote)) && !SECRET.test(`${content} ${quote}`)
      && (kind !== "entity" || plain(key)));
  const gone = learned.forget.map((nr) => facts[nr - 1]?.id).filter(Boolean);
  if (gone.length) await supabase.from("agent_memories").delete().in("id", gone);

  const summary = learned.summary.trim().slice(0, 1200);
  const save = fresh.slice(0, 6).map(({ kind, key, content, importance }) => ({
    p_kind: kind as string,
    p_key: kind === "entity" ? plain(key).replaceAll(" ", "_").slice(0, 100) : null,
    p_content: content.trim().slice(0, 500),
    p_importance: Math.min(5, Math.max(1, importance)),
  }));
  if (summary && !SECRET.test(summary)) {
    save.push({ p_kind: "episodic", p_key: `conversation:${conversationId}`, p_content: summary, p_importance: 2 });
  }
  if (save.length) {
    const vectors = await embedTexts(save.map((memory) => memory.p_content));
    for (const [i, memory] of save.entries()) {
      const saved = await supabase.rpc("save_agent_memory", { ...memory, p_embedding: vectors[i] });
      if (saved.error) throw saved.error;
    }
  }
  const updated = await supabase
    .from("agent_conversations").update({ summary, learned_to: messages.at(-1)!.created_at }).eq("id", conversationId);
  if (updated.error) throw updated.error;
}

