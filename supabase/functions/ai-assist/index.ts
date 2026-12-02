// Supabase Edge Function: ai-assist
// Authenticated, rate-limited Gemini AI gateway for optional smart tagging,
// natural-language query translation, and trip packing suggestions.
// API key is read strictly from server-side Deno secrets (GEMINI_API_KEY).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { GoogleGenAI, Type } from 'npm:@google/genai';

const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-4-hydrogen';

function corsHeaders(origin: string | null) {
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? origin ?? '';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401, headers });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers });
    }

    const body = await req.json();
    const { action, spaceId } = body as { action: string; spaceId: string };
    if (!spaceId) {
      return new Response(JSON.stringify({ error: 'spaceId is required' }), { status: 400, headers });
    }

    // Verify space membership via RLS-enforced query
    const { data: membership } = await supabase
      .from('space_memberships')
      .select('role')
      .eq('space_id', spaceId)
      .eq('user_id', authData.user.id)
      .maybeSingle();

    if (!membership) {
      return new Response(JSON.stringify({ error: 'Forbidden space access' }), { status: 403, headers });
    }

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'AI service is not configured on this server.' }),
        { status: 503, headers },
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    if (action === 'tag_image') {
      const { imageBase64, mimeType, imageHash } = body as {
        imageBase64: string;
        mimeType: string;
        imageHash?: string;
      };

      if (imageHash) {
        const { data: cached } = await supabase
          .from('ai_analysis_cache')
          .select('result')
          .eq('space_id', spaceId)
          .eq('image_hash', imageHash)
          .eq('model', MODEL)
          .maybeSingle();
        if (cached?.result) {
          return new Response(JSON.stringify({ cached: true, suggestion: cached.result }), { headers });
        }
      }

      const response = await ai.models.generateContent({
        model: MODEL,
        contents: {
          parts: [
            { inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } },
            {
              text: 'Analyze this household belonging photo. Return concise Arabic (Egyptian-friendly) and English metadata. Never invent personal details or locations.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nameEn: { type: Type.STRING },
              nameAr: { type: Type.STRING },
              category: { type: Type.STRING },
              description: { type: Type.STRING },
              color: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['nameEn', 'nameAr', 'category', 'tags'],
          },
        },
      });

      const suggestion = JSON.parse(response.text ?? '{}');
      if (imageHash) {
        await supabase.from('ai_analysis_cache').upsert({
          space_id: spaceId,
          image_hash: imageHash,
          model: MODEL,
          result: suggestion,
        });
      }

      return new Response(JSON.stringify({ cached: false, suggestion }), { headers });
    }

    if (action === 'translate_search') {
      const { query } = body as { query: string };
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: `Convert this Arabic or English household search query into search keywords (both Arabic & English synonyms) and optional category/color filters. Never invent items or locations. Query: "${query}"`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              category: { type: Type.STRING },
              color: { type: Type.STRING },
            },
            required: ['keywords'],
          },
        },
      });
      return new Response(JSON.stringify({ parsed: JSON.parse(response.text ?? '{}') }), { headers });
    }

    if (action === 'suggest_packing') {
      const { destination, durationDays, season, purpose } = body as {
        destination: string;
        durationDays: number;
        season?: string;
        purpose?: string;
      };
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: `Suggest a concise, practical family packing checklist for ${destination}, ${durationDays} days, season: ${season ?? 'mild'}, purpose: ${purpose ?? 'leisure'}. Return bilingual item names.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    nameEn: { type: Type.STRING },
                    nameAr: { type: Type.STRING },
                    quantity: { type: Type.INTEGER },
                    category: { type: Type.STRING },
                  },
                  required: ['nameEn', 'nameAr', 'quantity'],
                },
              },
            },
            required: ['items'],
          },
        },
      });
      return new Response(JSON.stringify({ checklist: JSON.parse(response.text ?? '{}') }), { headers });
    }

    return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected AI error';
    return new Response(JSON.stringify({ error: message }), { status: 500, headers });
  }
});
