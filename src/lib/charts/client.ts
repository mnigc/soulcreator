/**
 * 文章内嵌交互图表渲染器（Observable Plot + SVG 导出 PNG/CSV）。
 *
 * - 在 Markdown 正文中写：<div class="chart-mount" data-chart="treasury-yield-curve"></div>
 * - 数据在线请求同源边缘接口 /api/charts/:id（Worker 实时拉取 FRED/统计局并做 12 小时边缘缓存，项目不存本地数据快照）。
 * - 无框架运行时依赖；支持 Astro ClientRouter（astro:before-swap 清理 / astro:page-load 重挂）
 *   和全站主题切换（监听 html[data-theme]）。
 */
import { plot, line, dot, ruleY, areaY } from '@observablehq/plot';

type RowCurve = [string, number[]];
interface CurvePayload {
  id: string;
  asOf: string;
  unit: string;
  source: string;
  maturities: { col: string; short: string; zh: string }[];
  rows: RowCurve[];
}
interface SpreadPayload {
  id: string;
  asOf: string;
  unit: string;
  source: string;
  rows: [string, number][];
}
interface MultiLineSeriesMeta {
  key: string;
  label: string;
  color: 'green' | 'red' | 'amber' | 'slate';
  defaultOn: boolean;
}
interface MultiLinePayload {
  id: string;
  asOf: string;
  unit: string;
  source: string;
  series: MultiLineSeriesMeta[];
  refLine?: { value: number; label: string };
  rows: [string, (number | null)[]][];
}
type Payload = CurvePayload | SpreadPayload | MultiLinePayload;

const KNOWN_CHARTS = new Set([
  'treasury-yield-curve',
  'treasury-10y2y-spread',
  'us-inflation-measures',
  'china-cpi-ppi',
]);
const SANS = 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
const SERIF = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';

const dataCache = new Map<string, Promise<Payload>>();

function loadData(id: string): Promise<Payload> {
  if (!dataCache.has(id)) {
    const p = fetch(`/api/charts/${encodeURIComponent(id)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Payload>;
      })
      .catch((err) => {
        dataCache.delete(id);
        throw err;
      });
    dataCache.set(id, p);
  }
  return dataCache.get(id)!;
}

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function palette() {
  return {
    bg: cssVar('--card', '#FFFDF8'),
    fg: cssVar('--fg', '#1B1A17'),
    muted: cssVar('--muted', '#6E675C'),
    faint: cssVar('--faint', '#A79E8F'),
    border: cssVar('--border', '#DDD3BF'),
    green: cssVar('--green', '#0E4D3C'),
    red: cssVar('--red', '#C0391B'),
    amber: cssVar('--amber', '#B97A12'),
    slate: cssVar('--slate-blue', '#2C5F7C'),
  };
}

function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) {
    const base = Math.abs(max) || 1;
    min -= base * 0.1;
    max += base * 0.1;
  }
  const span = max - min;
  const rawStep = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step * 1e-6; v += step) {
    out.push(Math.round(v * 1e6) / 1e6);
  }
  return out;
}

function shiftMonths(ymd: string, deltaMonths: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const total = y * 12 + (m - 1) + deltaMonths;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const td = Math.min(d, lastDay);
  return `${ty}-${String(tm).padStart(2, '0')}-${String(td).padStart(2, '0')}`;
}

function dateMs(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00Z`);
}

/** 找到距离目标日期最近的交易日索引（平局取较新一天）。 */
function nearestRowIndex(dates: string[], target: string): number {
  const t = dateMs(target);
  let lo = 0;
  let hi = dates.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (dateMs(dates[mid]) < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  const prevDiff = t - dateMs(dates[lo - 1]);
  const nextDiff = dateMs(dates[lo]) - t;
  return prevDiff < nextDiff ? lo - 1 : lo;
}

function escapeCsvCell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of Array.from(text)) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  else if (cur && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.slice(0, -1) + '…';
  }
  return lines;
}

/** 克隆 SVG、内联计算样式后用 Canvas 合成带标题、来源和署名的 PNG（2x 高清）。 */
async function buildPngBlob(svg: SVGSVGElement, meta: {
  title: string; subtitle: string; metaLine: string; source: string; asOf: string;
}): Promise<Blob> {
  await document.fonts?.ready;
  const liveSvg = svg;
  const viewBox = liveSvg.viewBox.baseVal;
  const w = viewBox && viewBox.width ? viewBox.width : Number(liveSvg.getAttribute('width')) || 800;
  const h = viewBox && viewBox.height ? viewBox.height : Number(liveSvg.getAttribute('height')) || 340;

  const clone = liveSvg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('.chart-hover-layer').forEach((n) => n.remove());

  const srcNodes = Array.from(liveSvg.querySelectorAll('*')).filter((n) => !n.closest('.chart-hover-layer'));
  const dstNodes = Array.from(clone.querySelectorAll('*'));
  const props = [
    'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity',
    'opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline',
    'paint-order', 'stroke-linecap', 'stroke-linejoin',
  ];
  if (srcNodes.length === dstNodes.length) {
    srcNodes.forEach((src, i) => {
      const cs = getComputedStyle(src);
      const dst = dstNodes[i] as HTMLElement;
      props.forEach((p) => {
        const v = cs.getPropertyValue(p);
        if (v) dst.style.setProperty(p, v);
      });
    });
  }

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.style.background = 'transparent';

  const svgStr = new XMLSerializer().serializeToString(clone);
  const svgUrl = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }));

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('SVG rasterization failed'));
      im.src = svgUrl;
    });

    const c = palette();
    const pad = 40;
    const cardW = Math.max(880, w + pad * 2);
    const plotW = cardW - pad * 2;
    const plotH = Math.round((h / w) * plotW);

    // 先用测量画布计算标题/副标题实际折行行数，再定页头高度，保证不重叠
    const measure = document.createElement('canvas').getContext('2d')!;
    measure.font = `700 26px ${SANS}`;
    const titleLines = wrapCanvasText(measure, meta.title, cardW - pad * 2, 2);
    measure.font = `400 14px ${SANS}`;
    const subLines = wrapCanvasText(measure, meta.subtitle, cardW - pad * 2, 2);

    const titleBaseY = pad + 30;
    const subBaseY = titleBaseY + titleLines.length * 32 + 2;
    const metaBaseY = subBaseY + subLines.length * 20 + 8;
    const headerH = (meta.metaLine ? metaBaseY : subBaseY + subLines.length * 20) + 22;

    const footerH = 64;
    const cardH = headerH + plotH + footerH;
    const scale = 2;

    const canvas = document.createElement('canvas');
    canvas.width = cardW * scale;
    canvas.height = cardH * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, cardW, cardH);

    ctx.fillStyle = c.green;
    ctx.fillRect(pad, pad - 8, 42, 4);

    ctx.fillStyle = c.fg;
    ctx.font = `700 26px ${SANS}`;
    titleLines.forEach((line, i) => ctx.fillText(line, pad, titleBaseY + i * 32));

    ctx.fillStyle = c.muted;
    ctx.font = `400 14px ${SANS}`;
    subLines.forEach((line, i) => ctx.fillText(line, pad, subBaseY + i * 20));

    if (meta.metaLine) {
      ctx.font = `400 13px ui-monospace, Consolas, monospace`;
      ctx.fillText(meta.metaLine, pad, metaBaseY);
    }

    ctx.drawImage(img, pad, headerH, plotW, plotH);

    const footY = cardH - footerH;
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, footY);
    ctx.lineTo(cardW - pad, footY);
    ctx.stroke();

    ctx.fillStyle = c.muted;
    ctx.font = `400 13px ${SANS}`;
    const rightText = '经济说明书 · soulcreator.cn';
    ctx.font = `500 13px ${SANS}`;
    const rightW = ctx.measureText(rightText).width;
    ctx.fillStyle = c.green;
    ctx.fillText(rightText, cardW - pad - rightW, footY + 28);

    ctx.font = `400 12.5px ${SANS}`;
    ctx.fillStyle = c.muted;
    const sourceMax = cardW - pad * 2 - rightW - 24;
    let sourceText = `${meta.source} · 截至 ${meta.asOf}`;
    while (ctx.measureText(sourceText).width > sourceMax && sourceText.length > 4) {
      sourceText = sourceText.slice(0, -2);
    }
    ctx.fillText(sourceText, pad, footY + 28);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const text = '﻿' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
  downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className?: string, text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

abstract class BaseChart {
  mount: HTMLElement;
  locale: string;
  private ro: ResizeObserver;
  private destroyed = false;
  protected shell!: {
    root: HTMLDivElement;
    tabs: HTMLDivElement;
    extraControl: HTMLDivElement;
    metaLine: HTMLDivElement;
    legend: HTMLDivElement;
    stage: HTMLDivElement;
    tip: HTMLDivElement;
    source: HTMLElement;
    status: HTMLSpanElement;
  };
  protected data: any = null;
  protected lastWidth = 0;
  protected pngMeta = { title: '', subtitle: '', metaLine: '' };

  constructor(mount: HTMLElement) {
    this.mount = mount;
    this.locale = mount.dataset.locale || 'zh';
    const root = el('div', 'chart-card');
    const rule = el('div', 'chart-accent');
    const title = el('div', 'chart-title');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '3');
    const sub = el('p', 'chart-sub');
    const controls = el('div', 'chart-controls');
    const tabs = el('div', 'chart-tabs');
    tabs.setAttribute('role', 'tablist');
    const extraControl = el('div', 'chart-extra');
    controls.append(tabs, extraControl);
    const metaLine = el('div', 'chart-meta-line');
    const legend = el('div', 'chart-legend');
    const stage = el('div', 'chart-stage');
    const tip = el('div', 'chart-tip');
    tip.hidden = true;
    stage.appendChild(tip);

    const foot = el('div', 'chart-foot');
    const source = el('span', 'chart-source');
    const dl = el('div', 'chart-dl');
    const status = el('span', 'chart-status');
    const copyBtn = el('button', 'chart-btn', 'COPY');
    copyBtn.type = 'button';
    copyBtn.title = '复制图片到剪贴板';
    copyBtn.setAttribute('aria-label', '复制图片到剪贴板');
    const pngBtn = el('button', 'chart-btn', 'PNG');
    pngBtn.type = 'button';
    pngBtn.title = '下载高清 PNG 图片';
    pngBtn.setAttribute('aria-label', '下载高清 PNG 图片');
    const csvBtn = el('button', 'chart-btn', 'CSV');
    csvBtn.type = 'button';
    csvBtn.title = '下载当前视图 CSV 数据';
    csvBtn.setAttribute('aria-label', '下载当前视图 CSV 数据');
    dl.append(status, copyBtn, pngBtn, csvBtn);
    foot.append(source, dl);

    root.append(rule, title, sub, controls, metaLine, legend, stage, foot);
    this.mount.replaceChildren(root);

    this.shell = { root, tabs, extraControl, metaLine, legend, stage, tip, source, status };

    copyBtn.addEventListener('click', () => this.onCopy(copyBtn, copyBtn, pngBtn, csvBtn));
    pngBtn.addEventListener('click', () => this.onPng(copyBtn, pngBtn, csvBtn));
    csvBtn.addEventListener('click', () => {
      try {
        this.exportCsv();
        this.flash('已导出 CSV');
      } catch (e) {
        this.flash('导出失败');
      }
    });

    stage.addEventListener('pointermove', (e) => this.onPointerMove(e));
    stage.addEventListener('pointerleave', () => this.hideTip());

    let raf = 0;
    this.ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (this.destroyed) return;
        const w = this.plotWidth();
        if (this.data && Math.abs(w - this.lastWidth) > 4) this.drawPlot();
      });
    });
    this.ro.observe(stage);
  }

  protected isEn(): boolean {
    return this.locale === 'en';
  }

  protected plotWidth(): number {
    return Math.max(260, Math.floor(this.shell.stage.clientWidth || 640));
  }

  protected flash(msg: string) {
    this.shell.status.textContent = msg;
    clearTimeout((this.shell.status as any)._t);
    (this.shell.status as any)._t = setTimeout(() => { this.shell.status.textContent = ''; }, 2600);
  }

  private async onCopy(a: HTMLButtonElement, b: HTMLButtonElement, c: HTMLButtonElement, d: HTMLButtonElement) {
    const btns = [a, b, c, d];
    btns.forEach((x) => (x.disabled = true));
    try {
      const blob = await this.currentPng();
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined' && window.isSecureContext) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          this.flash('已复制图片');
          return;
        } catch { /* 权限被拒绝时退化为下载 */ }
      }
      downloadBlob(blob, `${this.filePrefix()}.png`);
      this.flash('已下载图片（剪贴板不可用）');
    } catch {
      this.flash('复制失败');
    } finally {
      btns.forEach((x) => (x.disabled = false));
    }
  }

  private async onPng(a: HTMLButtonElement, b: HTMLButtonElement, c: HTMLButtonElement) {
    [a, b, c].forEach((x) => (x.disabled = true));
    try {
      const blob = await this.currentPng();
      downloadBlob(blob, `${this.filePrefix()}.png`);
      this.flash('已保存 PNG');
    } catch {
      this.flash('导出失败，请重试');
    } finally {
      [a, b, c].forEach((x) => (x.disabled = false));
    }
  }

  protected async currentPng(): Promise<Blob> {
    const svg = this.shell.stage.querySelector('svg');
    if (!svg) throw new Error('no svg');
    return buildPngBlob(svg, {
      ...this.pngMeta,
      source: this.data.source,
      asOf: this.data.asOf,
    });
  }

  protected abstract filePrefix(): string;
  protected abstract exportCsv(): void;
  protected abstract drawPlot(): void;
  protected abstract onPointerMove(e: PointerEvent): void;
  protected abstract renderControls(): void;

  setData(data: Payload) {
    this.data = data;
    const titleEl = this.shell.root.querySelector('.chart-title') as HTMLElement;
    const subEl = this.shell.root.querySelector('.chart-sub') as HTMLElement;
    const titles: Record<string, { title: string; sub: string }> = {
      'treasury-yield-curve': {
        title: '美债收益率曲线：两个日期的形状对比',
        sub: '各期限固定到期收益率（%），可切换对比区间或自选起始日期。',
      },
      'treasury-10y2y-spread': {
        title: '美债 10Y-2Y 利差历史走势',
        sub: '10 年期减 2 年期国债收益率（基点 bp），红色区间为零轴以下的倒挂期。',
      },
      'us-inflation-measures': {
        title: '美国通胀四把尺子：核心 PCE 与核心 CPI 的罕见倒挂',
        sub: '12 个月同比涨幅（%）。虚线为 2% 目标参考线；2026 年 10 月 CPI 因 2025 年同月基期缺失无同比值，图中断线不硬连。点击右侧标签可开关曲线。',
      },
      'china-cpi-ppi': {
        title: '中国 CPI 与 PPI 同比：从 PPI 负增长到「剪刀差」',
        sub: '全国 CPI 与工业生产者出厂价格（PPI）当月同比（%）。虚线为零轴，下方代表同比下降。点击右侧标签可开关曲线。',
      },
    };
    const t = titles[data.id] || { title: data.id, sub: '' };
    titleEl.textContent = t.title;
    subEl.textContent = t.sub;
    this.pngMeta = { title: t.title, subtitle: t.sub, metaLine: '' };
    this.renderControls();
    this.drawPlot();
    this.shell.source.textContent = `${this.data.source} · 截至 ${this.data.asOf}`;
  }

  redraw() {
    if (this.destroyed || !this.data) return;
    this.renderControls();
    this.drawPlot();
  }

  protected renderTabs(items: { id: string; label: string; active: boolean; onClick: () => void }[]) {
    const frag = document.createDocumentFragment();
    items.forEach((it) => {
      const btn = el('button', `chart-tab${it.active ? ' is-active' : ''}`, it.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(it.active));
      btn.addEventListener('click', it.onClick);
      frag.appendChild(btn);
    });
    this.shell.tabs.replaceChildren(frag);
  }

  protected renderLegend(items: { color: string; text: string }[]) {
    const frag = document.createDocumentFragment();
    items.forEach((it) => {
      const item = el('span', 'chart-legend-item');
      const sw = el('span', 'chart-swatch');
      sw.style.background = it.color;
      item.append(sw, document.createTextNode(it.text));
      frag.appendChild(item);
    });
    this.shell.legend.replaceChildren(frag);
  }

  protected replacePlot(svg: SVGSVGElement, width: number) {
    this.lastWidth = width;
    svg.setAttribute('role', 'img');
    this.shell.stage.querySelector('svg')?.remove();
    this.shell.stage.insertBefore(svg, this.shell.tip);
    this.hideTip();
  }

  protected hideTip() {
    this.shell.tip.hidden = true;
    const hover = this.shell.stage.querySelector<SVGGElement>('.chart-hover-layer');
    if (hover) hover.style.display = 'none';
  }

  protected showTip(clientX: number, clientY: number, rowsHtml: string[]) {
    const tip = this.shell.tip;
    tip.innerHTML = rowsHtml.join('');
    tip.hidden = false;
    const stageRect = this.shell.stage.getBoundingClientRect();
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    let left = clientX - stageRect.left + 14;
    if (left + tipW > stageRect.width - 6) left = clientX - stageRect.left - tipW - 14;
    left = Math.max(4, left);
    let top = clientY - stageRect.top - tipH / 2;
    top = Math.max(4, Math.min(stageRect.height - tipH - 4, top));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  destroy() {
    this.destroyed = true;
    this.ro.disconnect();
    clearTimeout((this.shell?.status as any)?._t);
  }
}

function formatTimeAxis(width: number) {
  return (d: any) => {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    return width < 420 ? `${String(y).slice(2)}.${m}` : `${y}-${m}`;
  };
}

class YieldCurveChart extends BaseChart {
  private preset = '1y';
  private fromDate = '';
  private activeStartIdx = 0;
  private activeEndIdx = 0;

  constructor(mount: HTMLElement) {
    super(mount);
    this.preset = '1y';
  }

  protected filePrefix() {
    const d = (this.data as CurvePayload).rows;
    return `treasury-yield-curve_${d[this.activeStartIdx][0]}_${d[this.activeEndIdx][0]}`;
  }

  protected renderControls() {
    const data = this.data as CurvePayload;
    const dates = data.rows.map((r) => r[0]);
    const asOf = data.asOf;
    const presetTargets: Record<string, string> = {
      '1m': shiftMonths(asOf, -1),
      '3m': shiftMonths(asOf, -3),
      ytd: `${asOf.slice(0, 4)}-01-01`,
      '1y': shiftMonths(asOf, -12),
    };

    const labels: Record<string, string> = {
      '1m': '1 个月', '3m': '3 个月', ytd: '今年以来', '1y': '1 年',
    };
    const enLabels: Record<string, string> = {
      '1m': '1 month', '3m': '3 months', ytd: 'YTD', '1y': '1 year',
    };

    this.renderTabs(['1m', '3m', 'ytd', '1y'].map((id) => ({
      id,
      label: this.isEn() ? enLabels[id] : labels[id],
      active: this.preset === id,
      onClick: () => {
        this.preset = id;
        this.fromDate = '';
        this.redraw();
      },
    })));

    let fromInput = this.shell.extraControl.querySelector<HTMLInputElement>('input[type="date"]');
    if (!fromInput) {
      const wrap = el('label', 'chart-from');
      const span = el('span', '', '起始日');
      fromInput = el('input');
      fromInput.type = 'date';
      fromInput.addEventListener('change', () => {
        if (!fromInput.value) return;
        this.preset = '';
        this.fromDate = fromInput.value;
        this.redraw();
      });
      wrap.append(span, fromInput);
      this.shell.extraControl.replaceChildren(wrap);
    }
    const inputEl = fromInput!;
    inputEl.min = dates[0];
    inputEl.max = asOf;

    if (this.preset) {
      const target = presetTargets[this.preset];
      const idx = Math.min(dates.length - 2, nearestRowIndex(dates, target));
      this.activeStartIdx = Math.max(0, idx);
    } else if (this.fromDate) {
      this.activeStartIdx = nearestRowIndex(dates, this.fromDate);
    }
    this.activeEndIdx = dates.length - 1;
    inputEl.value = dates[this.activeStartIdx];

    const startDate = dates[this.activeStartIdx];
    const endDate = dates[this.activeEndIdx];
    this.shell.metaLine.textContent = `${startDate} 至 ${endDate}`;

    const c = palette();
    this.renderLegend([
      { color: c.amber, text: `${startDate}${this.isEn() ? '' : '（起始）'}` },
      { color: c.green, text: `${endDate}${this.isEn() ? '' : '（最新）'}` },
    ]);

    const d10 = (data.rows[this.activeEndIdx][1][4] - data.rows[this.activeStartIdx][1][4]) * 100;
    const metaText = `${startDate} → ${endDate} · 10年期 ${d10 >= 0 ? '+' : ''}${Math.round(d10)} bp`;
    this.shell.metaLine.textContent = metaText;
    this.pngMeta.metaLine = metaText;
  }

  protected drawPlot() {
    const data = this.data as CurvePayload;
    const c = palette();
    const sRow = data.rows[this.activeStartIdx];
    const eRow = data.rows[this.activeEndIdx];
    const labels = data.maturities.map((m) => m.short);
    const points = data.maturities.map((m, i) => ({
      label: m.short, nameZh: m.zh, start: sRow[1][i], end: eRow[1][i],
    }));

    const vals = [...sRow[1], ...eRow[1]].filter((v) => Number.isFinite(v));
    const ticks = niceTicks(Math.min(...vals) - 0.08, Math.max(...vals) + 0.08, 5);
    const width = this.plotWidth();
    const height = width < 480 ? 290 : 330;
    const marginLeft = width < 420 ? 44 : 52;
    const marginRight = width < 420 ? 14 : 24;
    const marginTop = 18;
    const marginBottom = 40;
    const inner = { marginLeft, marginRight, marginTop, marginBottom };

    const finalSvg = plot({
      width, height, marginLeft, marginRight, marginTop, marginBottom,
      x: { type: 'band', domain: labels, tickSize: 0, tickPadding: 12, label: null },
      y: { domain: [ticks[0], ticks[ticks.length - 1]], ticks, tickFormat: (v: any) => `${Number(v).toFixed(1)}%`, tickSize: 0, tickPadding: 8, label: null },
      style: { background: 'transparent', color: c.muted, fontSize: '11.5px', fontFamily: SANS },
      marks: [
        ruleY(ticks, { stroke: c.border, strokeWidth: 1 }),
        line(points, { x: 'label', y: 'start', stroke: c.amber, strokeWidth: 2.4, strokeLinecap: 'round' }),
        dot(points, { x: 'label', y: 'start', fill: c.amber, r: 4, className: 'curve-dot-start' }),
        line(points, { x: 'label', y: 'end', stroke: c.green, strokeWidth: 2.4, strokeLinecap: 'round' }),
        dot(points, { x: 'label', y: 'end', fill: c.green, r: 4, className: 'curve-dot-end' }),
      ],
    }) as SVGSVGElement;

    const hoverG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    hoverG.setAttribute('class', 'chart-hover-layer');
    hoverG.setAttribute('style', 'display:none');
    const hLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    hLine.setAttribute('y1', String(inner.marginTop));
    hLine.setAttribute('y2', String(height - inner.marginBottom));
    hLine.setAttribute('stroke', c.faint);
    hLine.setAttribute('stroke-dasharray', '3 3');
    const hC1 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const hC2 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    [hC1, hC2].forEach((h) => {
      h.setAttribute('r', '6');
      h.setAttribute('fill', 'none');
      h.setAttribute('stroke-width', '2');
    });
    hoverG.append(hLine, hC1, hC2);
    finalSvg.appendChild(hoverG);

    this.replacePlot(finalSvg, width);
  }

  protected onPointerMove(e: PointerEvent) {
    const svg = this.shell.stage.querySelector('svg');
    if (!svg || !this.data) return;
    const data = this.data as CurvePayload;
    const n = data.maturities.length;
    const allCircles = Array.from(svg.querySelectorAll<SVGCircleElement>('circle'));
    const startDots = allCircles.slice(0, n);
    const dots = allCircles.slice(n, n * 2);
    if (dots.length !== n || startDots.length !== n) return;

    const stageRect = this.shell.stage.getBoundingClientRect();
    const px = e.clientX - stageRect.left;
    let best = 0;
    let bestDist = Infinity;
    const localCenters = dots.map((c) => {
      const r = c.getBoundingClientRect();
      return r.left - stageRect.left + r.width / 2;
    });
    localCenters.forEach((x, i) => {
      const d = Math.abs(x - px);
      if (d < bestDist) { bestDist = d; best = i; }
    });

    const endDot = dots[best];
    const startDot = startDots[best];
    const svgRect = svg.getBoundingClientRect();
    const viewBox = svg.viewBox.baseVal;
    const cxView = (endDot.getBoundingClientRect().left - svgRect.left) / svgRect.width * viewBox.width;
    const c1cy = (startDot.getBoundingClientRect().top - svgRect.top) / svgRect.height * viewBox.height;
    const c2cy = (endDot.getBoundingClientRect().top - svgRect.top) / svgRect.height * viewBox.height;

    const hover = svg.querySelector<SVGGElement>('.chart-hover-layer');
    if (hover) {
      hover.style.display = '';
      const line = hover.querySelector('line')!;
      const cs = hover.querySelectorAll('circle');
      line.setAttribute('x1', String(cxView));
      line.setAttribute('x2', String(cxView));
      cs[0].setAttribute('cx', String(cxView));
      cs[0].setAttribute('cy', String(c1cy));
      cs[0].setAttribute('stroke', palette().amber);
      cs[1].setAttribute('cx', String(cxView));
      cs[1].setAttribute('cy', String(c2cy));
      cs[1].setAttribute('stroke', palette().green);
    }

    const sVal = data.rows[this.activeStartIdx][1][best];
    const eVal = data.rows[this.activeEndIdx][1][best];
    const diff = (eVal - sVal) * 100;
    const m = data.maturities[best];
    const html = [
      `<div class="chart-tip-head">期限：${m.zh}（${m.short}）</div>`,
      `<div class="chart-tip-row"><span>${data.rows[this.activeStartIdx][0]}</span><b>${sVal.toFixed(2)}%</b></div>`,
      `<div class="chart-tip-row"><span>${data.rows[this.activeEndIdx][0]}</span><b>${eVal.toFixed(2)}%</b></div>`,
      `<div class="chart-tip-row chart-tip-sub"><span>变动</span><b>${diff >= 0 ? '+' : ''}${Math.round(diff)} bp</b></div>`,
    ];
    this.showTip(localCenters[best] + stageRect.left, e.clientY, html);
  }

  protected exportCsv() {
    const data = this.data as CurvePayload;
    const sRow = data.rows[this.activeStartIdx];
    const eRow = data.rows[this.activeEndIdx];
    const rows: (string | number)[][] = [[
      'maturity', 'start_label', 'start_date', 'start_yield_pct', 'end_date', 'end_yield_pct', 'change_bp',
    ]];
    data.maturities.forEach((m, i) => {
      rows.push([
        m.short, m.zh, sRow[0], sRow[1][i], eRow[0], eRow[1][i], Math.round((eRow[1][i] - sRow[1][i]) * 10000) / 100,
      ]);
    });
    downloadCsv(this.filePrefix() + '.csv', rows);
  }
}

class SpreadLineChart extends BaseChart {
  private windowId = '5y';

  protected filePrefix() {
    const data = this.data as SpreadPayload;
    return `treasury-10y2y-spread_${this.viewRows()[0][0]}_${data.rows[data.rows.length - 1][0]}`;
  }

  private viewRows(): [string, number][] {
    const data = this.data as SpreadPayload;
    const months = ({ '6m': 6, '1y': 12, '2y': 24, '5y': 60 } as Record<string, number>)[this.windowId] || 60;
    const cutoff = shiftMonths(data.asOf, -months);
    return data.rows.filter((r) => r[0] >= cutoff);
  }

  protected renderControls() {
    const items = [
      { id: '6m', zh: '6个月', en: '6m' },
      { id: '1y', zh: '1年', en: '1Y' },
      { id: '2y', zh: '2年', en: '2Y' },
      { id: '5y', zh: '5年', en: '5Y' },
    ];
    this.renderTabs(items.map((it) => ({
      id: it.id, label: this.isEn() ? it.en : it.zh, active: this.windowId === it.id,
      onClick: () => { this.windowId = it.id; this.redraw(); },
    })));
    this.shell.extraControl.replaceChildren();

    const view = this.viewRows();
    const lastBp = view[view.length - 1][1];
    const stateTxt = lastBp < 0 ? '倒挂' : '正挂';
    this.shell.metaLine.textContent = `${view[0][0]} 至 ${view[view.length - 1][0]} · 最新 ${lastBp >= 0 ? '+' : ''}${lastBp} bp（${stateTxt}）`;
    this.pngMeta.metaLine = this.shell.metaLine.textContent;

    const c = palette();
    this.renderLegend([
      { color: c.green, text: '正挂（利差 > 0）' },
      { color: c.red, text: '倒挂（利差 < 0）' },
    ]);
  }

  protected drawPlot() {
    const c = palette();
    const view = this.viewRows();
    const vals = view.map((r) => r[1]);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(0, ...vals);
    const ticks = niceTicks(minV - (maxV - minV) * 0.04, maxV + (maxV - minV) * 0.04, 5);
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];

    const width = this.plotWidth();
    const height = width < 480 ? 290 : 330;
    const ML = width < 420 ? 46 : 54;
    const MR = width < 420 ? 16 : 28;
    const MT = 20;
    const MB = 40;

    // 按零轴正负切分线段，在交点线性插值，使色带精确贴合零轴
    type SegPt = { date: Date; bp: number };
    type Seg = { pts: SegPt[]; pos: boolean };
    const segs: Seg[] = [];
    for (let i = 0; i < view.length; i++) {
      const [label, bp] = view[i];
      const t = dateMs(label);
      const pos = bp >= 0;
      const cur = segs[segs.length - 1];
      if (!cur || cur.pos !== pos) {
        const newSeg: Seg = { pts: [], pos };
        if (cur && cur.pts.length) {
          const prev = cur.pts[cur.pts.length - 1];
          const prevT = prev.date.getTime();
          const ratio = prev.bp === bp ? 0 : prev.bp / (prev.bp - bp);
          const crossT = prevT + (t - prevT) * ratio;
          newSeg.pts.push({ date: new Date(crossT), bp: 0 });
          cur.pts.push({ date: new Date(crossT), bp: 0 });
        }
        segs.push(newSeg);
      }
      segs[segs.length - 1].pts.push({ date: new Date(t), bp });
    }

    const marks: any[] = [
      ruleY(ticks, { stroke: c.border, strokeWidth: 1 }),
    ];
    segs.forEach((s) => {
      const color = s.pos ? c.green : c.red;
      marks.push(areaY(s.pts, { x: 'date', y: 'bp', fill: color, fillOpacity: 0.12 }));
      marks.push(line(s.pts, { x: 'date', y: 'bp', stroke: color, strokeWidth: 1.8 }));
    });
    marks.push(ruleY([0], { stroke: c.fg, strokeWidth: 1.2, strokeDasharray: '4 3' }));

    const last = view[view.length - 1];
    marks.push(dot([{ date: new Date(dateMs(last[0])), bp: last[1] }], { x: 'date', y: 'bp', fill: last[1] < 0 ? c.red : c.green, stroke: c.bg, strokeWidth: 2, r: 5 }));

    const t0 = dateMs(view[0][0]);
    const t1 = dateMs(last[0]);
    const svg = plot({
      width, height, marginLeft: ML, marginRight: MR, marginTop: MT, marginBottom: MB,
      x: {
        type: 'utc', domain: [new Date(t0), new Date(t1)],
        ticks: width < 520 ? 4 : 6, tickFormat: formatTimeAxis(width), tickSize: 0, tickPadding: 12, label: null,
      },
      y: {
        domain: [yMin, yMax], ticks, tickFormat: (v: any) => {
          const n = Number(v);
          return n > 0 ? `+${n}` : `${n}`;
        }, tickSize: 0, tickPadding: 8, label: null,
      },
      style: { background: 'transparent', color: c.muted, fontSize: '11.5px', fontFamily: SANS },
      marks,
    }) as SVGSVGElement;

    const hoverG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    hoverG.setAttribute('class', 'chart-hover-layer');
    hoverG.setAttribute('style', 'display:none');
    const hLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    hLine.setAttribute('y1', String(MT));
    hLine.setAttribute('y2', String(height - MB));
    hLine.setAttribute('stroke', c.muted);
    hLine.setAttribute('stroke-dasharray', '3 3');
    const hDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    hDot.setAttribute('r', '5');
    hDot.setAttribute('stroke', c.bg);
    hDot.setAttribute('stroke-width', '2');
    hoverG.append(hLine, hDot);
    svg.appendChild(hoverG);

    // 存映射参数供 pointermove 精确还原坐标
    (svg as any)._chartMap = { t0, t1, yMin, yMax, ML, MR, MT, MB, width, height };
    this.replacePlot(svg, width);
  }

  protected onPointerMove(e: PointerEvent) {
    const svg = this.shell.stage.querySelector('svg') as (SVGSVGElement & { _chartMap?: any }) | null;
    if (!svg || !svg._chartMap || !this.data) return;
    const m = svg._chartMap;
    const view = this.viewRows();
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const ratio = Math.max(0, Math.min(1, (pt.x - m.ML) / (m.width - m.ML - m.MR)));
    const targetT = m.t0 + ratio * (m.t1 - m.t0);

    let lo = 0, hi = view.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (dateMs(view[mid][0]) < targetT) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(dateMs(view[lo - 1][0]) - targetT) < Math.abs(dateMs(view[lo][0]) - targetT)) lo -= 1;
    const [label, bp] = view[lo];
    const t = dateMs(label);

    const cxView = m.ML + ((t - m.t0) / (m.t1 - m.t0)) * (m.width - m.ML - m.MR);
    const cyView = m.MT + ((m.yMax - bp) / (m.yMax - m.yMin)) * (m.height - m.MT - m.MB);
    const color = bp < 0 ? palette().red : palette().green;

    const hover = svg.querySelector('.chart-hover-layer')!;
    hover.setAttribute('style', '');
    const line = hover.querySelector('line')!;
    line.setAttribute('x1', String(cxView));
    line.setAttribute('x2', String(cxView));
    const dot = hover.querySelector('circle')!;
    dot.setAttribute('cx', String(cxView));
    dot.setAttribute('cy', String(cyView));
    dot.setAttribute('fill', color);

    const localScreenX = (new DOMPoint(cxView, cyView).matrixTransform(svg.getScreenCTM()!).x);
    const stageRect = this.shell.stage.getBoundingClientRect();
    const html = [
      `<div class="chart-tip-head">${label}</div>`,
      `<div class="chart-tip-row"><span>10Y-2Y 利差</span><b style="color:${color}">${bp >= 0 ? '+' : ''}${bp} bp</b></div>`,
      `<div class="chart-tip-sub">${bp < 0 ? '零轴以下：曲线倒挂' : '零轴以上：正向倾斜'}</div>`,
    ];
    this.showTip(localScreenX, e.clientY, html);
  }

  protected exportCsv() {
    const rows: (string | number)[][] = [['date', 'spread_bp', 'regime']];
    this.viewRows().forEach(([d, bp]) => rows.push([d, bp, bp < 0 ? 'inversion' : 'normal']));
    downloadCsv(this.filePrefix() + '.csv', rows);
  }
}

class MultiLineChart extends BaseChart {
  private windowId = '5y';
  private activeSeries: boolean[] = [];

  protected filePrefix() {
    const data = this.data as MultiLinePayload;
    const view = this.viewRows();
    return `${data.id}_${view[0][0].slice(0, 7)}_${view[view.length - 1][0].slice(0, 7)}`;
  }

  private colorOf(key: string): string {
    const c = palette();
    return ({ green: c.green, red: c.red, amber: c.amber, slate: c.slate } as Record<string, string>)[key] || c.green;
  }

  private viewRows(): [string, (number | null)[]][] {
    const data = this.data as MultiLinePayload;
    const months = ({ '1y': 12, '3y': 36, '5y': 60, '10y': 120 } as Record<string, number>)[this.windowId];
    if (!months) return data.rows;
    const cutoff = shiftMonths(data.asOf, -months);
    return data.rows.filter((r) => r[0] >= cutoff);
  }

  private enabledIndices(): number[] {
    const data = this.data as MultiLinePayload;
    const out: number[] = [];
    data.series.forEach((_, i) => { if (this.activeSeries[i]) out.push(i); });
    return out;
  }

  protected renderControls() {
    const data = this.data as MultiLinePayload;
    if (this.activeSeries.length !== data.series.length) {
      this.activeSeries = data.series.map((s) => s.defaultOn);
    }

    const isUs = data.id === 'us-inflation-measures';
    const items = isUs
      ? [{ id: '1y', zh: '1年', en: '1Y' }, { id: '3y', zh: '3年', en: '3Y' }, { id: '5y', zh: '5年', en: '5Y' }, { id: '10y', zh: '10年', en: '10Y' }]
      : [{ id: '3y', zh: '3年', en: '3Y' }, { id: '5y', zh: '5年', en: '5Y' }, { id: 'all', zh: '2015以来', en: 'Since 2015' }];
    if (!items.some((it) => it.id === this.windowId)) this.windowId = '5y';

    this.renderTabs(items.map((it) => ({
      id: it.id, label: this.isEn() ? it.en : it.zh, active: this.windowId === it.id,
      onClick: () => { this.windowId = it.id; this.redraw(); },
    })));

    // 右侧曲线开关按钮（至少保留一条开启）
    const btnWrap = el('div', 'chart-series-toggles');
    data.series.forEach((s, i) => {
      const on = this.activeSeries[i];
      const btn = el('button', `chart-series-toggle${on ? ' is-on' : ''}`, '');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(on));
      const dotEl = el('span', 'chart-series-dot');
      dotEl.style.background = this.colorOf(s.color);
      btn.append(dotEl, document.createTextNode(s.label));
      btn.addEventListener('click', () => {
        if (this.activeSeries[i] && this.enabledIndices().length <= 1) {
          this.flash('至少保留一条曲线');
          return;
        }
        this.activeSeries[i] = !this.activeSeries[i];
        this.redraw();
      });
      btnWrap.appendChild(btn);
    });
    this.shell.extraControl.replaceChildren(btnWrap);

    const view = this.viewRows();
    const last = view[view.length - 1];
    const enabled = this.enabledIndices();
    const latestText = enabled.map((i) => {
      const v = last[1][i];
      return `${data.series[i].label} ${v == null ? '—' : `${v.toFixed(2)}%`}`;
    }).join(' · ');
    const rangeText = `${view[0][0].slice(0, 7)} 至 ${last[0].slice(0, 7)}`;
    this.shell.metaLine.textContent = `${rangeText} · 最新：${latestText}`;
    this.pngMeta.metaLine = this.shell.metaLine.textContent;

    this.renderLegend(enabled.map((i) => ({
      color: this.colorOf(data.series[i].color), text: `${data.series[i].label}（同比）`,
    })).concat(data.refLine ? [{ color: palette().muted, text: data.refLine.label }] : []));
  }

  protected drawPlot() {
    const data = this.data as MultiLinePayload;
    const c = palette();
    const view = this.viewRows();
    const enabled = this.enabledIndices();

    const vals: number[] = [];
    view.forEach((r) => enabled.forEach((i) => {
      const v = r[1][i];
      if (v != null && Number.isFinite(v)) vals.push(v);
    }));
    if (data.refLine) vals.push(data.refLine.value);
    if (!vals.length) return;
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 1);
    const ticks = niceTicks(minV - span * 0.08, maxV + span * 0.08, 5);
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];

    const width = this.plotWidth();
    const height = width < 480 ? 300 : 340;
    const ML = width < 420 ? 46 : 54;
    const MR = width < 420 ? 16 : 28;
    const MT = 20;
    const MB = 40;

    const marks: any[] = [ruleY(ticks, { stroke: c.border, strokeWidth: 1 })];
    enabled.forEach((sIdx) => {
      const color = this.colorOf(data.series[sIdx].color);
      // 按连续非空月份切分线段，基期缺失月份断线处理（如 2026-10 CPI 同比）
      let seg: { date: Date; v: number }[] = [];
      const flush = () => {
        if (seg.length > 1) marks.push(line(seg, { x: 'date', y: 'v', stroke: color, strokeWidth: 2.2, strokeLinecap: 'round' }));
        else if (seg.length === 1) marks.push(dot(seg, { x: 'date', y: 'v', fill: color, r: 3 }));
        seg = [];
      };
      view.forEach((r) => {
        const v = r[1][sIdx];
        if (v == null || !Number.isFinite(v)) flush();
        else seg.push({ date: new Date(dateMs(r[0])), v });
      });
      flush();

      // 末端最新有效值圆点
      for (let k = view.length - 1; k >= 0; k--) {
        const v = view[k][1][sIdx];
        if (v != null && Number.isFinite(v)) {
          marks.push(dot([{ date: new Date(dateMs(view[k][0])), v }], {
            x: 'date', y: 'v', fill: color, stroke: c.bg, strokeWidth: 2, r: 5,
          }));
          break;
        }
      }
    });

    if (data.refLine) {
      const isZero = data.refLine.value === 0;
      marks.push(ruleY([data.refLine.value], {
        stroke: isZero ? c.fg : c.red, strokeWidth: isZero ? 1.3 : 1.2, strokeDasharray: isZero ? undefined : '5 4',
      }));
    }

    const t0 = dateMs(view[0][0]);
    const t1 = dateMs(view[view.length - 1][0]);
    const svg = plot({
      width, height, marginLeft: ML, marginRight: MR, marginTop: MT, marginBottom: MB,
      x: {
        type: 'utc', domain: [new Date(t0), new Date(t1)],
        ticks: width < 520 ? 4 : 6, tickFormat: formatTimeAxis(width), tickSize: 0, tickPadding: 12, label: null,
      },
      y: {
        domain: [yMin, yMax], ticks,
        tickFormat: (v: any) => `${Number(v)}%`,
        tickSize: 0, tickPadding: 8, label: null,
      },
      style: { background: 'transparent', color: c.muted, fontSize: '11.5px', fontFamily: SANS },
      marks,
    }) as SVGSVGElement;

    const hoverG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    hoverG.setAttribute('class', 'chart-hover-layer');
    hoverG.setAttribute('style', 'display:none');
    const hLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    hLine.setAttribute('y1', String(MT));
    hLine.setAttribute('y2', String(height - MB));
    hLine.setAttribute('stroke', c.muted);
    hLine.setAttribute('stroke-dasharray', '3 3');
    hoverG.appendChild(hLine);
    const hDots: SVGCircleElement[] = [];
    enabled.forEach((sIdx) => {
      const d = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      d.setAttribute('r', '5');
      d.setAttribute('stroke', c.bg);
      d.setAttribute('stroke-width', '2');
      d.setAttribute('fill', this.colorOf(data.series[sIdx].color));
      d.dataset.sidx = String(sIdx);
      hoverG.appendChild(d);
      hDots.push(d);
    });
    svg.appendChild(hoverG);

    (svg as any)._chartMap = { t0, t1, yMin, yMax, ML, MR, MT, MB, width, height, enabled };
    this.replacePlot(svg, width);
  }

  protected onPointerMove(e: PointerEvent) {
    const svg = this.shell.stage.querySelector('svg') as (SVGSVGElement & { _chartMap?: any }) | null;
    if (!svg || !svg._chartMap || !this.data) return;
    const m = svg._chartMap;
    const data = this.data as MultiLinePayload;
    const view = this.viewRows();
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const ratio = Math.max(0, Math.min(1, (pt.x - m.ML) / (m.width - m.ML - m.MR)));
    const targetT = m.t0 + ratio * (m.t1 - m.t0);

    let lo = 0, hi = view.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (dateMs(view[mid][0]) < targetT) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(dateMs(view[lo - 1][0]) - targetT) < Math.abs(dateMs(view[lo][0]) - targetT)) lo -= 1;
    const [label, rowVals] = view[lo];
    const t = dateMs(label);

    const cxView = m.ML + ((t - m.t0) / Math.max(1, m.t1 - m.t0)) * (m.width - m.ML - m.MR);
    const hover = svg.querySelector('.chart-hover-layer')!;
    hover.setAttribute('style', '');
    const lineEl = hover.querySelector('line')!;
    lineEl.setAttribute('x1', String(cxView));
    lineEl.setAttribute('x2', String(cxView));

    const html: string[] = [`<div class="chart-tip-head">${label.slice(0, 7)}</div>`];
    let hasNull = false;
    (m.enabled as number[]).forEach((sIdx) => {
      const v = rowVals[sIdx];
      const color = this.colorOf(data.series[sIdx].color);
      const dotEl = hover.querySelector(`circle[data-sidx="${sIdx}"]`) as SVGCircleElement | null;
      if (v != null && dotEl) {
        const cyView = m.MT + ((m.yMax - v) / (m.yMax - m.yMin)) * (m.height - m.MT - m.MB);
        dotEl.setAttribute('cx', String(cxView));
        dotEl.setAttribute('cy', String(cyView));
        dotEl.setAttribute('display', '');
      } else if (dotEl) {
        dotEl.setAttribute('display', 'none');
      }
      if (v == null) hasNull = true;
      html.push(`<div class="chart-tip-row"><span>${data.series[sIdx].label}</span><b style="color:${color}">${v == null ? '—' : `${v.toFixed(2)}%`}</b></div>`);
    });
    if (hasNull) {
      html.push('<div class="chart-tip-sub">—：上年同月基期数据缺失，未公布同比</div>');
    }

    const localScreenX = new DOMPoint(cxView, m.MT + 20).matrixTransform(ctm).x;
    this.showTip(localScreenX, e.clientY, html);
  }

  protected exportCsv() {
    const data = this.data as MultiLinePayload;
    const enabled = this.enabledIndices();
    const rows: (string | number)[][] = [['date', ...enabled.map((i) => `${data.series[i].key}_yoy_pct`)]];
    this.viewRows().forEach(([d, vals]) => {
      rows.push([d, ...enabled.map((i) => vals[i] == null ? '' : vals[i]!)]);
    });
    downloadCsv(this.filePrefix() + '.csv', rows);
  }
}

function createChart(mount: HTMLElement): BaseChart | null {
  const id = mount.dataset.chart || '';
  if (!KNOWN_CHARTS.has(id)) return null;
  mount.dataset.mounted = '1';
  const instance = id === 'treasury-yield-curve'
    ? new YieldCurveChart(mount)
    : id === 'treasury-10y2y-spread'
      ? new SpreadLineChart(mount)
      : new MultiLineChart(mount);

  loadData(id)
    .then((data) => {
      if (!(mount as any)._destroyed && mount.isConnected) instance.setData(data);
    })
    .catch(() => {
      mount.innerHTML = '<p class="chart-error">图表数据暂时加载失败，正文中的数据结论不受影响。</p>';
    });
  return instance;
}

const active = new Set<BaseChart>();
let themeObserver: MutationObserver | null = null;

function mountAll() {
  document.querySelectorAll<HTMLElement>('.chart-mount[data-chart]').forEach((node) => {
    if (node.dataset.mounted === '1') return;
    const inst = createChart(node);
    if (inst) active.add(inst);
  });
}

function destroyAll() {
  active.forEach((inst) => {
    (inst.mount as any)._destroyed = true;
    inst.destroy();
  });
  active.clear();
}

if (!(window as any).__scCharts) {
  (window as any).__scCharts = true;

  themeObserver = new MutationObserver(() => {
    active.forEach((inst) => inst.redraw());
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  document.addEventListener('astro:before-swap', destroyAll);
  document.addEventListener('astro:page-load', () => { mountAll(); });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAll, { once: true });
  } else {
    mountAll();
  }
}
