import {
  ApiError,
  authHeaders,
  chatCompletionsUrl,
  ensureApiKey,
  MODELS,
  toApiError,
} from "./config.js";

function tightenJsonSchema(schema: Record<string, unknown>): Record<string, unknown> {
  if (schema.type === "object" && schema.properties && typeof schema.properties === "object") {
    const properties = schema.properties as Record<string, unknown>;
    return {
      ...schema,
      additionalProperties: false,
      properties: Object.fromEntries(
        Object.entries(properties).map(([key, value]) => [
          key,
          tightenJsonSchema(value as Record<string, unknown>),
        ])
      ),
    };
  }
  if (schema.type === "array" && schema.items) {
    return {
      ...schema,
      items: tightenJsonSchema(schema.items as Record<string, unknown>),
    };
  }
  return schema;
}

export async function chatJson(options: {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
}): Promise<unknown> {
  ensureApiKey();
  try {
    const schema = tightenJsonSchema(options.schema);
    const res = await fetch(chatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify({
        model: MODELS.text,
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: options.user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: options.schemaName,
            strict: true,
            schema,
          },
        },
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; code?: string };
      choices?: { message?: { content?: string } }[];
    };

    if (!res.ok) {
      const detail = payload.error?.message || res.statusText;
      if (res.status === 401 || payload.error?.code === "invalid_api_key") {
        throw new ApiError(
          401,
          "Chave TOKEN_PLAN_API_KEY inválida ou expirada. Gere uma nova no Alibaba Token Plan (sk-sp-…) e reinicie o servidor."
        );
      }
      throw new ApiError(res.status, detail || "Falha na geração de texto.");
    }

    const content = payload.choices?.[0]?.message?.content;
    if (!content || typeof content !== "string") {
      throw new ApiError(502, "Resposta de texto vazia do modelo.");
    }

    return JSON.parse(content);
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new ApiError(502, "Resposta JSON inválida do modelo.");
    }
    throw toApiError(err);
  }
}