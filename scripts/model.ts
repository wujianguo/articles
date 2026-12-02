import { z } from 'zod';
import { InputError } from './errors';

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string(),
        message: z.object({ content: z.string() }),
      }),
    )
    .min(1),
});
export function requiredKey(): string {
  const key = process.env['OPENAI_API_KEY'];
  if (!key?.trim())
    throw new InputError(
      'Missing GitHub Actions secret: OPENAI_API_KEY. Configure it in repository Settings > Secrets and variables > Actions.',
    );
  return key;
}

export async function ask(system: string, content: string): Promise<unknown> {
  const key = requiredKey();
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(180000),
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env['TRANSLATION_MODEL'] || 'gpt-4.1-mini',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 16000,
    }),
  });
  if (!response.ok)
    throw new InputError(
      `Translation API failed (HTTP ${response.status}); check OPENAI_API_KEY, model access and quota. Response bodies are not logged.`,
    );
  const payload: unknown = await response.json();
  const result = responseSchema.safeParse(payload);
  const choice = result.success ? result.data.choices[0] : undefined;
  if (!choice || choice.finish_reason !== 'stop')
    throw new InputError(
      'Translation API returned an incomplete or invalid result.',
    );
  try {
    const parsed: unknown = JSON.parse(choice.message.content);
    return parsed;
  } catch {
    throw new InputError('Translation API returned invalid JSON.');
  }
}
