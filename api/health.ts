export function GET() {
  return Response.json({ ok: true, hasKey: Boolean(process.env.TOKEN_PLAN_API_KEY) });
}
