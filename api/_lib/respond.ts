import { ApiError } from "./token-plan/config.js";

type Handler = (body: Record<string, any>) => Promise<unknown>;

/** Wraps a JSON body handler into a Vercel Function POST handler. */
export function postHandler(handler: Handler) {
  return async (req: Request) => {
    try {
      const body = (await req.json().catch(() => ({}))) ?? {};
      const data = await handler(body as Record<string, any>);
      return Response.json(data);
    } catch (err) {
      if (err instanceof ApiError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      console.error(err);
      return Response.json(
        { error: "Erro interno ao processar requisição com IA." },
        { status: 500 }
      );
    }
  };
}
