import { synthesizeSpeech } from "./_lib/gemini.js";
import { postHandler } from "./_lib/respond.js";

export const POST = postHandler(synthesizeSpeech);
