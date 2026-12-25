/**
 * 同步文章内嵌图表所需的 FRED 数据到 public/data/charts/*.json。
 *
 * - 数据源：FRED 公开 CSV 导出（无需 API Key），序列口径在 JSON 中一并记录。
 * - 绝不编造数字：解析失败、空数据或网络异常时，如果本地已有快照则保留原快照并让构建继续；
 *   只有在「首次拉取失败且本地无快照」时才让命令失败退出。
 */
import { mkdir, writeFile, rename, readFile, access } from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.resolve('public/data/charts');
const CSV_URL =
  'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS3MO,DGS1,DGS2,DGS5,DGS10,DGS30,T10Y2Y';

const MATURITIES = [
  { col: 'DGS3MO', short: '3 mo', zh: '3个月' },
  { col: 'DGS1', short: '1 yr', zh: '1年' },
  { col: 'DGS2', short: '2 yr', zh: '2年' },
  { col: 'DGS5', short: '5 yr', zh: '5年' },
  { col: 'DGS10', short: '10 yr', zh: '10年' },
  { col: 'DGS30', short: '30 yr', zh: '30年' },
];

function parseCsv(text) {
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

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const curvePath = path.join(OUT_DIR, 'treasury-yield-curve.json');
  const spreadPath = path.join(OUT_DIR, 'treasury-10y2y-spread.json');

  try {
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
  } catch (err) {
    const hasCurve = await exists(curvePath);
    const hasSpread = await exists(spreadPath);
    if (hasCurve && hasSpread) {
      console.warn(`[charts:sync] FRED 同步失败（${err.message}），保留 public/data/charts 中已有快照继续构建。`);
      return;
    }
    throw new Error(`[charts:sync] 首次拉取失败且本地无缓存快照：${err.message}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
