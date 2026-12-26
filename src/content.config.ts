import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const writing = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    pubDate: z.coerce.date(),
    description: z.string().optional(),
    draft: z.boolean().default(false),
    category: z.string().optional(),
  }),
});

// 专业站详情页。文件按 <locale>/<slug>.md 组织,id 形如 zh/macroinvest;
// 卡片上的名称、徽章、外链等身份信息仍在 src/data/site.ts,这里只放正文。
const stations = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/stations' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { writing, stations };
