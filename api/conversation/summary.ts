import { summarizeConversation } from "../_lib/token-plan/index.js";
import { postHandler } from "../_lib/respond.js";

export const POST = postHandler(summarizeConversation);
