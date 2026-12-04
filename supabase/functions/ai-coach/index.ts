// Deno Edge Function for cost-capped AI Fitness Coach (Gemini 2.5 Flash Lite)
// Deploy with: supabase functions deploy ai-coach

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_MODEL = 'gemini-2.5-flash-lite';

interface CoachRequestPayload {
  message?: unknown;
  contextSummary?: unknown;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

// @ts-expect-error Deno global is available in Supabase Edge Functions runtime
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const payload = (await req.json()) as CoachRequestPayload;
    const message =
      typeof payload.message === 'string' ? payload.message.trim() : '';
    const contextSummary =
      typeof payload.contextSummary === 'string'
        ? payload.contextSummary.trim()
        : '';

    if (!message) {
      return jsonResponse({ error: 'Field "message" is required.' }, 400);
    }

    if (message.length > 1000) {
      return jsonResponse(
        { error: 'Message exceeds 1000 character limit.' },
        400
      );
    }

    // @ts-expect-error Deno global is available in Supabase Edge Functions runtime
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return jsonResponse(
        { error: 'GEMINI_API_KEY is not configured on the server.' },
        500
      );
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const prompt = [
      'You are a concise, evidence-based strength and conditioning coach.',
      'Give practical, safe, actionable advice in 3-5 sentences.',
      contextSummary ? `Athlete context: ${contextSummary}` : '',
      `Question: ${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 300,
        },
      }),
    });

    if (!geminiRes.ok) {
      return jsonResponse(
        { error: 'Upstream AI service error.' },
        502
      );
    }

    const data = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const reply =
      data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ??
      'Stay consistent with controlled reps and progressive overload.';

    return jsonResponse({ reply }, 200);
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }
});
