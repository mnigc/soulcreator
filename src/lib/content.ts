import { getCollection } from 'astro:content';
import type { Locale } from '../i18n';

export type Post = Awaited<ReturnType<typeof getPosts>>[number];

/** All published posts (written in Chinese; the en site lists them as-is). */
export async function getPosts() {
  const posts = await getCollection('writing', ({ data }) => !data.draft);
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** 专业站详情文档,返回「slug → entry」映射;某语言缺文时回退到中文版。 */
export async function getStationDocs(locale: Locale) {
  const all = await getCollection('stations', ({ data }) => !data.draft);
  const byId = new Map(all.map((e) => [e.id, e]));
  const pick = (slug: string) => byId.get(`${locale}/${slug}`) ?? byId.get(`zh/${slug}`);
  const { stations } = await import('../data/site');
  return new Map(stations.map((s) => [s.slug, pick(s.slug)]).filter(([, e]) => e) as [string, (typeof all)[number]][]);
}

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
