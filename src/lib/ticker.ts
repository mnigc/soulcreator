// 首页数据条:构建时从 invest-platform 公开 API 取数。
// 静态站只在部署时刷新;要每日更新,给部署加每日定时重建,或在 invest API 加 CORS 后改客户端拉取。
// 取数失败返回 null,页面显示占位符,绝不编造数字。

import type { Locale } from '../i18n';

export interface TickerItem {
  labelZh: string;
  labelEn: string;
  value: string;
  delta?: string;
  deltaClass?: 'up' | 'down' | '';
  noteZh: string;
  noteEn: string;
  /** 点击后落到 invest 平台对应的解读页 */
  href: string;
}

const ORIGIN = 'https://invest.soulcreator.cn';
const API = `${ORIGIN}/api/v1`;

async function getJson(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

const fmt = (n: number, digits = 2) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export async function getTicker(locale: Locale = 'zh'): Promise<TickerItem[]> {
  const zh = locale === 'zh';
  const [liq, consensus] = await Promise.all([
    getJson('analysis/liquidity.json'),
    getJson('analysis/macro-consensus.json'),
  ]);

  const items: TickerItem[] = [];

  const cur = liq?.current;
  if (cur?.netLiquidityTrn != null) {
    const wk = cur.weeklyChangeTrn ?? 0;
    items.push({
      labelZh: '美国净流动性', labelEn: 'US Net Liquidity',
      // 单位跟着语言走:中文用「万亿」,英文用 T(trillion)
      value: `$${fmt(cur.netLiquidityTrn)}${zh ? '万亿' : 'T'}`,
      delta: `${wk >= 0 ? '▲' : '▼'} ${fmt(Math.abs(wk), 3)}`,
      deltaClass: wk >= 0 ? 'up' : 'down',
      noteZh: `5 年分位 ${Math.round(cur.percentile5y)}% · 截至 ${cur.asOf}`,
      noteEn: `5y percentile ${Math.round(cur.percentile5y)}% · as of ${cur.asOf}`,
      href: `${ORIGIN}/indicators/global-liquidity`,
    });
  }

  const signals: any[] = consensus?.signals ?? [];
  const byId = (id: string) => signals.find((s) => s.id === id);
  const push = (
    s: any, labelZh: string, labelEn: string,
    value: string, noteZh: string, noteEn: string, path: string,
  ) => { if (s) items.push({ labelZh, labelEn, value, noteZh, noteEn, href: `${ORIGIN}${path}` }); };

  const vix = byId('vix');
  push(vix, 'VIX 恐慌指数', 'VIX', vix ? fmt(vix.current, 1) : '', '风险情绪', 'Risk sentiment', '/signal-board');
  const spread = byId('spread');
  push(spread, '美债 10Y-2Y 利差', '10Y-2Y Spread', spread ? `${fmt(spread.current)}%` : '', '收益率曲线', 'Yield curve', '/analysis/yield-curve');
  const infl = byId('inflation');
  push(infl, '10 年通胀预期', '10y Inflation Exp.', infl ? `${fmt(infl.current)}%` : '', '盈亏平衡通胀', 'Breakeven inflation', '/analysis/inflation-anchor');
  const credit = byId('credit');
  push(credit, 'BBB 信用利差', 'BBB Credit Spread', credit ? `${fmt(credit.current)}%` : '', '信用压力', 'Credit stress', '/analysis/credit-stress');

  const score = consensus?.consensusScore;
  if (score?.overall != null) {
    items.push({
      labelZh: '宏观一致性', labelEn: 'Macro Consensus',
      value: zh ? `${Math.round(score.overall)} 分` : `${Math.round(score.overall)}/100`,
      noteZh: `流动性 ${Math.round(score.liquidity)} · 增长 ${Math.round(score.growth)} · 风险 ${Math.round(score.risk)}`,
      noteEn: `Liquidity ${Math.round(score.liquidity)} · Growth ${Math.round(score.growth)} · Risk ${Math.round(score.risk)}`,
      href: `${ORIGIN}/analysis/macro-consensus`,
    });
  }

  return items;
}
