export function GET() {
  return Response.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
}
