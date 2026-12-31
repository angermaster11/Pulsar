import { fail } from "@/lib/api";
import { explain, isRateLimit } from "@/lib/agent/models";

export const teacherFail = (error: unknown) => fail(isRateLimit(error) ? 429 : 502, explain(error).message);
