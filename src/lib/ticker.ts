// 首页数据条:构建时从 macroedge 公开 API 取数。
// 静态站只在部署时刷新;要每日更新,给部署加每日定时重建,或在 API 加 CORS 后改客户端拉取。
// 拉取失败会重试,仍失败则回退到最近一次成功写入的快照(真实历史数据,带原 asOf 日期),绝不编造数字。

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Locale } from '../i18n';

export interface TickerItem {
  labelZh: string;
  labelEn: string;
  value: string;
  delta?: string;
  deltaClass?: 'up' | 'down' | '';
  noteZh: string;
  noteEn: string;
  /** 点击后落到 macroedge 平台对应的解读页 */
  href: string;
}

const ORIGIN = 'https://macroedge.soulcreator.cn';
const API = `${ORIGIN}/api/v1`;
const SNAPSHOT_FILE = path.resolve('src/data/ticker-snapshot.json');

interface RawTickerData {
  liq: any | null;
  consensus: any | null;
  fetchedAt?: string;
}

async function getJsonOnce(urlPath: string): Promise<any | null> {
  const res = await fetch(`${API}/${urlPath}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json?.success) throw new Error('API success=false');
  return json.data;
}

async function getJson(urlPath: string, retries = 3): Promise<any | null> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await getJsonOnce(urlPath);
    } catch (err: any) {
      const reason = err?.cause?.code || err?.message || String(err);
      console.warn(`[ticker] 拉取 ${urlPath} 第 ${attempt}/${retries} 次失败：${reason}`);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, attempt * 1500));
      }
    }
  }
  return null;
}

async function readSnapshot(): Promise<RawTickerData | null> {
  try {
    const raw = JSON.parse(await readFile(SNAPSHOT_FILE, 'utf8'));
    return raw?.liq || raw?.consensus ? raw : null;
  } catch {
    return null;
  }
}

async function saveSnapshot(data: RawTickerData): Promise<void> {
  try {
    await writeFile(SNAPSHOT_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  } catch (err: any) {
    console.warn(`[ticker] 快照写入失败（忽略）：${err?.message || err}`);
  }
}

const fmt = (n: number, digits = 2) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

function buildTicker(raw: RawTickerData, locale: Locale): TickerItem[] {
  const { liq, consensus } = raw;
  const zh = locale === 'zh';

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

// 同一进程内多个页面(zh/en 首页与数据页)共享一次取数结果
let dataPromise: Promise<RawTickerData> | null = null;

function loadData(): Promise<RawTickerData> {
  if (!dataPromise) {
    dataPromise = (async () => {
      const [liq, consensus] = await Promise.all([
        getJson('analysis/liquidity.json'),
        getJson('analysis/macro-consensus.json'),
      ]);
      const live: RawTickerData = { liq, consensus, fetchedAt: new Date().toISOString() };
      // 实时数据能组成有效指标卡才采用并更新快照；否则回退本地快照
      if (buildTicker(live, 'zh').length > 0) {
        await saveSnapshot(live);
        return live;
      }
      const snap = await readSnapshot();
      if (snap) {
        console.warn(`[ticker] 线上 API 本次不可用，使用本地快照（抓取于 ${snap.fetchedAt || '未知'}）构建。`);
        return snap;
      }
      return live;
    })();
  }
  return dataPromise;
}

export async function getTicker(locale: Locale = 'zh'): Promise<TickerItem[]> {
  const raw = await loadData();
  return buildTicker(raw, locale);
}
