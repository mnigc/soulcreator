// 全站品牌与栏目数据 — 改品牌名、频道、专业站只改这里。
export const brand = {
  zh: { name: '经济说明书', en: 'Economy Manual', slogan: '财经讲人话 · 看懂钱的流向' },
  en: { name: 'Economy Manual', en: '经济说明书', slogan: 'Economics in plain language · Follow the money' },
} as const;

export const channels = [
  { name: '全球信息差', handle: '@global_info_gap', url: 'https://t.me/global_info_gap',
    descZh: '深度解读为主，经济与商业，每天 5 篇以内。', descEn: 'In-depth reads on economy and business, up to 5 a day.' },
  { name: '每日宏观经济数据', handle: '@daily_econ_data', url: 'https://t.me/daily_econ_data',
    descZh: '跟着数据走，不凑数。美国与中国宏观数据，发布即更新。', descEn: 'US and China macro data, published as it lands. No filler.' },
];

export interface StationShot {
  src: string;
  altZh: string;
  altEn: string;
  capZh?: string;
  capEn?: string;
}

export interface Station {
  slug: string;
  en: string;
  zh: string;
  nameEn: string;
  /** 问题式导语:这个站替读者回答什么问题(卡片与详情页头部用) */
  questionZh: string;
  questionEn: string;
  descZh: string;
  descEn: string;
  badgeZh: string;
  badgeEn: string;
  url: string;
  /** 详情页主按钮文案;没有 url 时留空 */
  ctaZh?: string;
  ctaEn?: string;
  cadenceZh: string;
  cadenceEn: string;
  sourceZh: string;
  sourceEn: string;
  accessZh: string;
  accessEn: string;
  /** 详情页界面截图(放 public/stations/ 下) */
  shots?: StationShot[];
}

export const stations: Station[] = [
  { slug: 'macropilot',
    en: 'MacroPilot', zh: '宏观策略引擎', nameEn: 'Macro Strategy Engine', badgeZh: '', badgeEn: '',
    questionZh: '宏观判断怎么落成仓位？',
    questionEn: 'How does a macro view become position sizes?',
    descZh: '七个策略引擎（定投、体制、波动率目标、估值锚、情绪、漂移、财报）共用一个纸面执行器，输出目标权重表，附回测与纸面交易。',
    descEn: 'Seven strategy engines share one paper executor and output a target-weight table — with backtests and paper trading.',
    url: 'https://github.com/mnigc/MacroPilot', ctaZh: '查看项目', ctaEn: 'View project',
    cadenceZh: '随研究更新', cadenceEn: 'Updated with research',
    sourceZh: 'FRED · yfinance · multpl · OpenNews', sourceEn: 'FRED · yfinance · multpl · OpenNews',
    accessZh: '开源框架 · GitHub', accessEn: 'Open source · GitHub' },
  { slug: 'invest-platform',
    en: 'Invest Platform · Macro Edge', zh: '个人投资平台', nameEn: 'Investment Platform', badgeZh: '', badgeEn: '',
    questionZh: '现在市场处于什么状态？',
    questionEn: 'What state is the market in right now?',
    descZh: '组合信号板、黄金决策、净流动性分位。每交易日自动同步，图表全程可视化。',
    descEn: 'Signal board, gold decisions and net-liquidity percentiles, synced every trading day.',
    url: 'https://invest.soulcreator.cn', ctaZh: '打开平台', ctaEn: 'Open the platform',
    cadenceZh: '每交易日同步', cadenceEn: 'Synced every trading day',
    sourceZh: 'FRED · Yahoo Finance · gold-api', sourceEn: 'FRED · Yahoo Finance · gold-api',
    accessZh: '公开只读', accessEn: 'Public read-only',
    shots: [
      { src: '/stations/invest-signal-board.png',
        altZh: '投资平台 · 组合信号板页面截图', altEn: 'Invest Platform — signal board screenshot',
        capZh: '组合信号板:多路信号加权成一张 0–100 的综合分', capEn: 'Signal board: multi-source signals weighted into one 0–100 score' },
      { src: '/stations/invest-liquidity.png',
        altZh: '投资平台 · 全球流动性页面截图', altEn: 'Invest Platform — global liquidity screenshot',
        capZh: '全球流动性:净流动性水平、周变化与 5 年分位', capEn: 'Global liquidity: level, weekly change and 5-year percentile' },
      { src: '/stations/invest-gold.png',
        altZh: '投资平台 · 黄金决策页面截图', altEn: 'Invest Platform — gold decision screenshot',
        capZh: '黄金决策:美元相关性、双因子残差、央行购金与动量', capEn: 'Gold: dollar correlation, dual-factor residual, central-bank buying, momentum' },
    ] },
  { slug: 'a-share-terminal',
    en: 'A-Share Terminal', zh: 'A 股短线终端', nameEn: 'A-Share Terminal', badgeZh: '本地工具', badgeEn: 'Local tool',
    questionZh: '今天资金在做什么？',
    questionEn: 'Where is the money moving today?',
    descZh: '龙虎榜、蓄势池、事件引擎与纸面交易。方法论公开展示，信号不对外提供。',
    descEn: 'Dragon-tiger list, setup pools and paper trading. Method shown, signals not provided.',
    url: '',
    cadenceZh: '每交易日收盘后', cadenceEn: 'After each market close',
    sourceZh: '交易所公开数据', sourceEn: 'Exchange public data',
    accessZh: '本地自用 · 方法公开', accessEn: 'Local tool · method public' },
];

export const videos = [
  { titleZh: '钱还在转，工作为什么没了？', titleEn: 'Money still moves — where did the jobs go?',
    subZh: '就业的底层机制：岗位由购买力决定', subEn: 'Jobs are set by purchasing power',
    metaZh: '即将发布 · 约 14 分钟 · 附口播稿与数据来源', metaEn: 'Coming soon · ~14 min · transcript & sources',
    bigZh: '钱还在转，工作为什么没了？', bigEn: 'Where did the jobs go?', dur: '14:12', tone: 'green' },
  { titleZh: '一艘船，发明了股票', titleEn: 'One ship invented the stock',
    subZh: '股票起源与价格机制：股价到底谁说了算', subEn: 'Origins of stocks and how prices form',
    metaZh: '制作中', metaEn: 'In production',
    bigZh: '一艘船，发明了股票', bigEn: 'One ship invented the stock', dur: '—', tone: 'brown' },
  { titleZh: '降息的钱，去了哪', titleEn: 'Where does rate-cut money go?',
    subZh: '流动性传导的三道闸门', subEn: 'Three gates in liquidity transmission',
    metaZh: '选题池 · 敬请期待', metaEn: 'In the topic pool',
    bigZh: '降息的钱，去了哪', bigEn: 'Where does the money go?', dur: '筹备中', tone: 'red' },
];
