import OpenAI from 'openai';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

const client = process.env.GROQ_API_KEY
  ? new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: GROQ_BASE_URL
    })
  : null;

export const MODELS = {
  fast: process.env.GROQ_FAST_MODEL || 'llama-3.1-8b-instant',
  structural: process.env.GROQ_STRUCTURAL_MODEL || 'llama-3.3-70b-versatile'
};

export async function askGroq({ model = MODELS.fast, messages, temperature = 0.25, json = false }) {
  if (!client) {
    throw new Error('GROQ_API_KEY is not configured');
  }

  const response = await client.chat.completions.create({
    model,
    messages,
    temperature,
    response_format: json ? { type: 'json_object' } : undefined
  });

  return response.choices?.[0]?.message?.content?.trim() || '';
}

export function isGroqConfigured() {
  return Boolean(client);
}
