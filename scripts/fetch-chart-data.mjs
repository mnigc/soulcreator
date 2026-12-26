/**
 * 同步文章内嵌图表所需的公开数据到 public/data/charts/*.json。
 *
 * - 数据源：FRED 公开 CSV 导出（美债、美国 CPI/PCE）与东方财富数据中心（中国 CPI/PPI，原始来源国家统计局）。
 * - 绝不编造数字：各组任务独立拉取；解析失败、空数据或网络异常时，如果本地已有快照则保留原快照并让构建继续；
 *   只有在「某组首次拉取失败且本地无快照」时才让命令失败退出。
 */
import { mkdir, writeFile, rename, access } from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.resolve('public/data/charts');
const CSV_URL =
  'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS3MO,DGS1,DGS2,DGS5,DGS10,DGS30,T10Y2Y';
const US_INFLATION_CSV_URL =
  'https://fred.stlouisfed.org/graph/fredgraph.csv?id=PCEPI,PCEPILFE,CPIAUCSL,CPILFESL';

const MATURITIES = [
  { col: 'DGS3MO', short: '3 mo', zh: '3个月' },
  { col: 'DGS1', short: '1 yr', zh: '1年' },
  { col: 'DGS2', short: '2 yr', zh: '2年' },
  { col: 'DGS5', short: '5 yr', zh: '5年' },
  { col: 'DGS10', short: '10 yr', zh: '10年' },
  { col: 'DGS30', short: '30 yr', zh: '30年' },
];

function parseCsv(text) {
  if (!text.startsWith('observation_date') && !text.startsWith('DATE')) {
    throw new Error('返回内容不是 CSV 表格');
  }
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(',').map((h) => h.trim());
  const dateCol = header[0] === 'DATE' || header[0] === 'observation_date' ? 0 : header.indexOf('DATE');
  if (dateCol < 0) throw new Error('CSV 缺少日期列');
  const colIdx = Object.fromEntries(header.map((h, i) => [h, i]));

  for (const col of [...MATURITIES.map((m) => m.col), 'T10Y2Y']) {
    if (!(col in colIdx)) throw new Error(`CSV 缺少序列 ${col}`);
  }

  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = { date: cells[dateCol] };
    for (const m of MATURITIES) {
      const raw = cells[colIdx[m.col]];
      row[m.col] = raw === '' || raw === '.' || raw == null ? null : Number(raw);
    }
    const spread = cells[colIdx.T10Y2Y];
    row.T10Y2Y = spread === '' || spread === '.' || spread == null ? null : Number(spread);
    return row;
  }).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
}

function minusYears(dateStr, years) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.tmp`;
  await writeFile(tmp, JSON.stringify(data), 'utf8');
  await rename(tmp, filePath);
}

/** 通用兜底：同步失败时保留已有快照；无快照才抛出错误。 */
async function runWithFallback(label, filePaths, task) {
  try {
    await task();
  } catch (err) {
    const flags = await Promise.all(filePaths.map(exists));
    if (flags.every(Boolean)) {
      console.warn(`[charts:sync] ${label}同步失败（${err.message}），保留 public/data/charts 中已有快照继续构建。`);
      return;
    }
    throw new Error(`[charts:sync] ${label}首次拉取失败且本地无缓存快照：${err.message}`);
  }
}

async function syncTreasuryCharts() {
  const curvePath = path.join(OUT_DIR, 'treasury-yield-curve.json');
  const spreadPath = path.join(OUT_DIR, 'treasury-10y2y-spread.json');

  await runWithFallback('美债曲线/利差', [curvePath, spreadPath], async () => {
    const res = await fetch(CSV_URL, { signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`FRED HTTP ${res.status}`);
    const text = await res.text();
    const parsed = parseCsv(text);
    if (!parsed.length) throw new Error('CSV 解析后为空');

    // 1. 收益率曲线：保留 6 个期限都完整的交易日，取最近 3 年供自定义日期对比
    const completeCurve = parsed.filter((r) => MATURITIES.every((m) => Number.isFinite(r[m.col])));
    if (completeCurve.length < 20) throw new Error('完整收益率曲线样本不足');
    const curveAsOf = completeCurve[completeCurve.length - 1].date;
    const curveCutoff = minusYears(curveAsOf, 3);
    const curveRows = completeCurve
      .filter((r) => r.date >= curveCutoff)
      .map((r) => [r.date, MATURITIES.map((m) => r[m.col])]);

    // 2. 10Y-2Y 利差：转换为基点 bp 存储（FRED T10Y2Y 原始单位为百分点），取最近 5 年
    const spreadAll = parsed.filter((r) => Number.isFinite(r.T10Y2Y));
    if (spreadAll.length < 20) throw new Error('利差样本不足');
    const spreadAsOf = spreadAll[spreadAll.length - 1].date;
    const spreadCutoff = minusYears(spreadAsOf, 5);
    const spreadRows = spreadAll
      .filter((r) => r.date >= spreadCutoff)
      .map((r) => [r.date, Math.round(r.T10Y2Y * 10000) / 100]);

    const now = new Date().toISOString();
    const curvePayload = {
      id: 'treasury-yield-curve',
      asOf: curveAsOf,
      updatedAt: now,
      unit: '%',
      seriesIds: MATURITIES.map((m) => m.col),
      source: 'Federal Reserve Board (H.15) via FRED',
      maturities: MATURITIES,
      rows: curveRows,
    };
    const spreadPayload = {
      id: 'treasury-10y2y-spread',
      asOf: spreadAsOf,
      updatedAt: now,
      unit: 'bp',
      seriesIds: ['T10Y2Y', 'DGS10', 'DGS2'],
      source: 'Federal Reserve Board via FRED · T10Y2Y',
      rows: spreadRows,
    };

    await writeJsonAtomic(curvePath, curvePayload);
    await writeJsonAtomic(spreadPath, spreadPayload);
    console.log(`[charts:sync] 收益率曲线 ${curveRows.length} 个交易日，截至 ${curveAsOf}`);
    console.log(`[charts:sync] 10Y-2Y 利差 ${spreadRows.length} 个交易日，截至 ${spreadAsOf}（最新 ${spreadRows[spreadRows.length - 1][1]} bp）`);
  });
}

async function syncUsInflation() {
  const outPath = path.join(OUT_DIR, 'us-inflation-measures.json');
  const cols = ['PCEPILFE', 'CPILFESL', 'PCEPI', 'CPIAUCSL'];

  await runWithFallback('美国通胀四指标', [outPath], async () => {
    const res = await fetch(US_INFLATION_CSV_URL, { signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`FRED HTTP ${res.status}`);
    const text = await res.text();
    if (!text.startsWith('observation_date') && !text.startsWith('DATE')) {
      throw new Error('美国通胀接口未返回 CSV');
    }
    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(',').map((h) => h.trim());
    const colIdx = Object.fromEntries(header.map((h, i) => [h, i]));
    for (const c of cols) {
      if (!(c in colIdx)) throw new Error(`CSV 缺少序列 ${c}`);
    }

    const byKey = new Map();
    const dates = [];
    for (const line of lines.slice(1)) {
      const cells = line.split(',');
      const date = cells[0];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rec = { date };
      for (const c of cols) {
        const raw = cells[colIdx[c]];
        const v = raw === '' || raw === '.' || raw == null ? null : Number(raw);
        rec[c] = Number.isFinite(v) ? v : null;
      }
      byKey.set(date.slice(0, 7), rec);
      dates.push(date);
    }

    // 12 个月同比：必须严格匹配上年同月，基期缺失（如 2025-10 CPI 停摆缺月）时记为 null，不硬凑
    const rows = [];
    for (const date of dates) {
      if (date < '2000-01-01') continue;
      const cur = byKey.get(date.slice(0, 7));
      const [y, m] = date.slice(0, 7).split('-').map(Number);
      const base = byKey.get(`${y - 1}-${String(m).padStart(2, '0')}`);
      const vals = cols.map((c) => {
        if (cur[c] == null || !base || base[c] == null) return null;
        return Math.round(((cur[c] / base[c]) - 1) * 10000) / 100;
      });
      rows.push([date, vals]);
    }

    if (rows.length < 250) throw new Error(`美国通胀样本不足：${rows.length}`);
    const last = rows[rows.length - 1];
    if (last[1].some((v) => v == null)) throw new Error('美国通胀最新月份存在缺失值');
    const asOf = last[0];

    const payload = {
      id: 'us-inflation-measures',
      asOf,
      updatedAt: new Date().toISOString(),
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
    await writeJsonAtomic(outPath, payload);
    console.log(`[charts:sync] 美国通胀四指标 ${rows.length} 个月，截至 ${asOf}（核心PCE ${last[1][0]}%、核心CPI ${last[1][1]}%）`);
  });
}

async function syncChinaPrices() {
  const outPath = path.join(OUT_DIR, 'china-cpi-ppi.json');

  await runWithFallback('中国 CPI/PPI', [outPath], async () => {
    const headers = { 'User-Agent': 'Mozilla/5.0', Referer: 'https://data.eastmoney.com/' };
    const emUrl = (report) =>
      `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=${report}&columns=ALL&pageSize=500&pageNumber=1&sortColumns=REPORT_DATE&sortTypes=-1`;

    const [cpiRes, ppiRes] = await Promise.all([
      fetch(emUrl('RPT_ECONOMY_CPI'), { headers, signal: AbortSignal.timeout(25000) }),
      fetch(emUrl('RPT_ECONOMY_PPI'), { headers, signal: AbortSignal.timeout(25000) }),
    ]);
    if (!cpiRes.ok || !ppiRes.ok) throw new Error(`东方财富 HTTP CPI ${cpiRes.status} / PPI ${ppiRes.status}`);
    const [cpiJson, ppiJson] = await Promise.all([cpiRes.json(), ppiRes.json()]);
    const cpiData = cpiJson?.result?.data;
    const ppiData = ppiJson?.result?.data;
    if (!Array.isArray(cpiData) || !Array.isArray(ppiData) || !cpiData.length || !ppiData.length) {
      throw new Error('东方财富 CPI/PPI 返回结构为空');
    }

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
    if (merged.length < 120) throw new Error(`中国 CPI/PPI 有效月份不足：${merged.length}`);

    const asOf = merged[merged.length - 1][0];
    const payload = {
      id: 'china-cpi-ppi',
      asOf,
      updatedAt: new Date().toISOString(),
      unit: '%',
      source: '国家统计局（东方财富数据中心整理：全国 CPI 当月同比、PPI 当月同比）',
      series: [
        { key: 'CPI_YOY', label: 'CPI 同比', color: 'green', defaultOn: true },
        { key: 'PPI_YOY', label: 'PPI 同比', color: 'red', defaultOn: true },
      ],
      refLine: { value: 0, label: '0% 零轴' },
      rows: merged,
    };
    await writeJsonAtomic(outPath, payload);
    console.log(`[charts:sync] 中国 CPI/PPI ${merged.length} 个月，截至 ${asOf}（CPI ${merged[merged.length - 1][1][0]}%、PPI ${merged[merged.length - 1][1][1]}%）`);
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await syncTreasuryCharts();
  await syncUsInflation();
  await syncChinaPrices();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
