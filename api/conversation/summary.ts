import { summarizeConversation } from "../_lib/gemini";
import { postHandler } from "../_lib/respond";

export const POST = postHandler(summarizeConversation);
