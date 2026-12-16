import { SERVER_XP_RULES } from "../_lib/gemini.js";

export function GET() {
  return Response.json({ xpRules: SERVER_XP_RULES });
}
