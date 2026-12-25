// 跨站互链组件的数据快照：与 src/data/site.ts 同源，构建时内嵌进 stations.js 并输出 stations.json。
import { brand, stations } from '../../data/site';

export const SITE_ORIGIN = 'https://soulcreator.cn';

export interface StationEmbedItem {
  slug: string;
  kind: 'web' | 'repo' | 'local';
  name: { zh: string; en: string };
  sub: string;
  question: { zh: string; en: string };
  url: string;
  cta: { zh: string; en: string };
  badge: { zh: string; en: string };
  access: { zh: string; en: string };
  detailUrl: { zh: string; en: string };
}

export interface StationsEmbedPayload {
  version: number;
  brand: {
    name: { zh: string; en: string };
    home: { zh: string; en: string };
    dataHub: { zh: string; en: string };
  };
  stations: StationEmbedItem[];
}

export function buildStationsPayload(): StationsEmbedPayload {
  return {
    version: 1,
    brand: {
      name: { zh: brand.zh.name, en: brand.en.name },
      home: { zh: `${SITE_ORIGIN}/zh/`, en: `${SITE_ORIGIN}/en/` },
      dataHub: { zh: `${SITE_ORIGIN}/zh/data/`, en: `${SITE_ORIGIN}/en/data/` },
    },
    stations: stations.map((s): StationEmbedItem => {
      const kind = !s.url ? 'local' : /github\.com/i.test(s.url) ? 'repo' : 'web';
      return {
        slug: s.slug,
        kind,
        name: { zh: s.zh, en: s.nameEn || s.en },
        sub: s.en,
        question: { zh: s.questionZh, en: s.questionEn },
        url: s.url,
        cta: { zh: s.ctaZh || '查看项目', en: s.ctaEn || 'View project' },
        badge: {
          zh: kind === 'local' ? s.badgeZh || s.accessZh : kind === 'repo' ? 'GitHub' : '',
          en: kind === 'local' ? s.badgeEn || s.accessEn : kind === 'repo' ? 'GitHub' : '',
        },
        access: { zh: s.accessZh, en: s.accessEn },
        detailUrl: {
          zh: `${SITE_ORIGIN}/zh/data/${s.slug}/`,
          en: `${SITE_ORIGIN}/en/data/${s.slug}/`,
        },
      };
    }),
  };
}
