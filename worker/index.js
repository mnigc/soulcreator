/**
 * soulcreator 主站 Worker 入口：
 * - 静态页面 / JS / CSS / 图片由 Cloudflare 静态资产层直接分发（run_worker_first 默认 false，不进这里）。
 * - 只有非资产路径（如 /api/charts/*）会进 Worker：
 *   - GET /api/charts/:id 实时拉取 FRED / 东方财富公开数据，在边缘侧计算后缓存 12 小时，再下发精简 JSON。
 *   - 仓库与本地均不保存任何图表数据快照文件；接口失败不缓存错误结果，前端保留降级提示。
 */

const MATURITIES = [
  { col: 'DGS3MO', short: '3 mo', zh: '3个月' },
  { col: 'DGS1', short: '1 yr', zh: '1年' },
  { col: 'DGS2', short: '2 yr', zh: '2年' },
  { col: 'DGS5', short: '5 yr', zh: '5年' },
  { col: 'DGS10', short: '10 yr', zh: '10年' },
  { col: 'DGS30', short: '30 yr', zh: '30年' },
];

const US_INFLATION_COLS = ['PCEPILFE', 'CPILFESL', 'PCEPI', 'CPIAUCSL'];
const EDGE_TTL_SECONDS = 12 * 60 * 60; // 边缘缓存 12 小时（月度宏观数据完全足够，日度利率每天也会刷新两次）
const BROWSER_TTL_SECONDS = 60 * 60; // 浏览器 HTTP 缓存 1 小时

function minusYears(dateStr, years) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

function parseFredCsv(text, expectedCols) {
  if (!text.startsWith('observation_date') && !text.startsWith('DATE')) {
    throw new Error('FRED 未返回有效 CSV');
  }
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(',').map((h) => h.trim());
  const colIdx = Object.fromEntries(header.map((h, i) => [h, i]));
  for (const c of expectedCols) {
    if (!(c in colIdx)) throw new Error(`FRED CSV 缺少序列 ${c}`);
  }
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = { date: cells[0] };
    for (const c of expectedCols) {
      const raw = cells[colIdx[c]];
      row[c] = raw === '' || raw === '.' || raw == null ? null : Number(raw);
    }
    return row;
  }).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
}

async function fetchFredCsv(ids, cosd) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${ids.join(',')}&cosd=${cosd}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'soulcreator-macro-charts/1.0 (+https://soulcreator.cn)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`FRED HTTP ${res.status}`);
  return parseFredCsv(await res.text(), ids);
}

// 同一 Worker 实例内 30 分钟记忆缓存美债原始 CSV，避免曲线与利差两个图表重复请求 FRED
let treasuryRawCache = null;
let treasuryInflight = null;
function getTreasuryRaw() {
  if (treasuryRawCache && Date.now() - treasuryRawCache.at < 30 * 60 * 1000) {
    return Promise.resolve(treasuryRawCache.data);
  }
  if (!treasuryInflight) {
    treasuryInflight = fetchFredCsv(
      [...MATURITIES.map((m) => m.col), 'T10Y2Y'],
      minusYears(new Date().toISOString().slice(0, 10), 6),
    ).then((data) => {
      treasuryRawCache = { at: Date.now(), data };
      treasuryInflight = null;
      return data;
    }).catch((err) => {
      treasuryInflight = null;
      throw err;
    });
  }
  return treasuryInflight;
}

async function buildTreasuryCurve() {
  const parsed = await getTreasuryRaw();
  const complete = parsed.filter((r) => MATURITIES.every((m) => Number.isFinite(r[m.col])));
  if (complete.length < 20) throw new Error('美债收益率曲线样本不足');
  const asOf = complete[complete.length - 1].date;
  const cutoff = minusYears(asOf, 3);
  return {
    id: 'treasury-yield-curve',
    asOf,
    unit: '%',
    seriesIds: MATURITIES.map((m) => m.col),
    source: 'Federal Reserve Board (H.15) via FRED',
    maturities: MATURITIES,
    rows: complete.filter((r) => r.date >= cutoff).map((r) => [r.date, MATURITIES.map((m) => r[m.col])]),
  };
}

async function buildTreasurySpread() {
  const parsed = await getTreasuryRaw();
  const all = parsed.filter((r) => Number.isFinite(r.T10Y2Y));
  if (all.length < 20) throw new Error('美债 10Y-2Y 利差样本不足');
  const asOf = all[all.length - 1].date;
  const cutoff = minusYears(asOf, 5);
  return {
    id: 'treasury-10y2y-spread',
    asOf,
    unit: 'bp',
    seriesIds: ['T10Y2Y', 'DGS10', 'DGS2'],
    source: 'Federal Reserve Board via FRED · T10Y2Y',
    rows: all.filter((r) => r.date >= cutoff).map((r) => [r.date, Math.round(r.T10Y2Y * 10000) / 100]),
  };
}

async function buildUsInflation() {
  const cols = US_INFLATION_COLS;
  const parsed = await fetchFredCsv(cols, '1999-11-01');
  const byKey = new Map(parsed.map((r) => [r.date.slice(0, 7), r]));
  const rows = [];
  for (const cur of parsed) {
    const date = cur.date;
    if (date < '2000-01-01') continue;
    const [y, m] = date.slice(0, 7).split('-').map(Number);
    const base = byKey.get(`${y - 1}-${String(m).padStart(2, '0')}`);
    const vals = cols.map((c) => {
      if (cur[c] == null || !base || base[c] == null) return null;
      return Math.round(((cur[c] / base[c]) - 1) * 10000) / 100;
    });
    rows.push([date, vals]);
  }
  if (rows.length < 250) throw new Error('美国通胀样本不足');
  const last = rows[rows.length - 1];
  if (last[1].some((v) => v == null)) throw new Error('美国通胀最新月份缺失');
  return {
    id: 'us-inflation-measures',
    asOf: last[0],
    unit: '%',
    source: 'BEA · BLS via FRED（PCEPI / PCEPILFE / CPIAUCSL / CPILFESL 同比）',
    series: [
      { key: 'PCEPILFE', label: '核心 PCE', color: 'green', defaultOn: true },
      { key: 'CPILFESL', label: '核心 CPI', color: 'red', defaultOn: true },
      { key: 'PCEPI', label: '整体 PCE', color: 'amber', defaultOn: true },
      { key: 'CPIAUCSL', label: '整体 CPI', color: 'slate', defaultOn: false },
    ],
    refLine: { value: 2, label: '2% 通胀目标' },
    rows,
  };
}

async function fetchEastMoney(reportName, columns) {
  const url = new URL('https://datacenter-web.eastmoney.com/api/data/v1/get');
  url.searchParams.set('reportName', reportName);
  url.searchParams.set('columns', columns);
  url.searchParams.set('filter', "(REPORT_DATE>='2015-01-01')");
  url.searchParams.set('pageSize', '200');
  url.searchParams.set('pageNumber', '1');
  url.searchParams.set('sortColumns', 'REPORT_DATE');
  url.searchParams.set('sortTypes', '-1');
  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://data.eastmoney.com/' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`东方财富 HTTP ${res.status}`);
  const json = await res.json();
  const data = json?.result?.data;
  if (!Array.isArray(data) || !data.length) throw new Error(`${reportName} 返回空数据`);
  return data;
}

async function buildChinaPrices() {
  const [cpiData, ppiData] = await Promise.all([
    fetchEastMoney('RPT_ECONOMY_CPI', 'REPORT_DATE,NATIONAL_SAME'),
    fetchEastMoney('RPT_ECONOMY_PPI', 'REPORT_DATE,BASE_SAME'),
  ]);
  const ppiMap = new Map();
  for (const item of ppiData) {
    if (Number.isFinite(item.BASE_SAME)) ppiMap.set(String(item.REPORT_DATE).slice(0, 10), item.BASE_SAME);
  }
  const merged = [];
  for (const item of cpiData) {
    const d = String(item.REPORT_DATE).slice(0, 10);
    if (d < '2015-01-01' || !ppiMap.has(d)) continue;
    if (Number.isFinite(item.NATIONAL_SAME)) merged.push([d, [item.NATIONAL_SAME, ppiMap.get(d)]]);
  }
  merged.sort((a, b) => a[0].localeCompare(b[0]));
  if (merged.length < 120) throw new Error(`中国 CPI/PPI 月份不足：${merged.length}`);
  return {
    id: 'china-cpi-ppi',
    asOf: merged[merged.length - 1][0],
    unit: '%',
    source: '国家统计局（东方财富数据中心整理：全国 CPI 当月同比、PPI 当月同比）',
    series: [
      { key: 'CPI_YOY', label: 'CPI 同比', color: 'green', defaultOn: true },
      { key: 'PPI_YOY', label: 'PPI 同比', color: 'red', defaultOn: true },
    ],
    refLine: { value: 0, label: '0% 零轴' },
    rows: merged,
  };
}

const BUILDERS = {
  'treasury-yield-curve': buildTreasuryCurve,
  'treasury-10y2y-spread': buildTreasurySpread,
  'us-inflation-measures': buildUsInflation,
  'china-cpi-ppi': buildChinaPrices,
};

async function handleChartApi(request, ctx) {
  if (request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET' } });
  }
  const url = new URL(request.url);
  const id = url.pathname.replace(/^\/api\/charts\//, '').replace(/\/+$/, '');
  const builder = BUILDERS[id];
  if (!builder) {
    return Response.json({ error: 'unknown chart id' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  // 规范化缓存键（去掉查询参数，避免缓存碎片化）
  const cacheKey = new Request(`${url.origin}/api/charts/${id}`, { method: 'GET' });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) {
    const res = new Response(cached.body, cached);
    res.headers.set('X-Chart-Cache', 'HIT');
    return res;
  }

  const payload = await builder();
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': `public, max-age=${BROWSER_TTL_SECONDS}, s-maxage=${EDGE_TTL_SECONDS}`,
    'Access-Control-Allow-Origin': '*',
    'X-Chart-Cache': 'MISS',
  });
  const res = new Response(JSON.stringify(payload), { status: 200, headers });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/charts/')) {
      try {
        return await handleChartApi(request, ctx);
      } catch (err) {
        return Response.json(
          { error: 'chart upstream temporarily unavailable' },
          { status: 502, headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } },
        );
      }
    }
    // 其余路径交给静态资产层（正常静态页在到达本 Worker 前已被资产层直接响应）
    return env.ASSETS.fetch(request);
  },
};
