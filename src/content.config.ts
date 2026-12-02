import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const articles = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/articles' }),
  schema: z.object({
    title: z.string().min(1),
    titleEn: z.string().min(1),
    date: z.string().date(),
    sourceUrl: z.string().url(),
    original: z.string().min(1),
    translation: z.string().min(1),
  }),
});
export const collections = { articles };
