import type { Locale } from './types';

type Dict = Record<string, string>;

const zh: Dict = {
  'nav.skip': '跳到内容',
  'nav.label': '站内导航',
  'nav.home': '首页',
  'nav.video': '视频',
  'nav.data': '数据研究',
  'nav.writing': '观察',
  'nav.about': '关于',
  'theme.auto': '主题：跟随系统',
  'theme.light': '主题：浅色',
  'theme.dark': '主题：深色',

  'meta.home.title': '经济说明书 — 财经讲人话 · 看懂钱的流向',
  'meta.home.desc':
    '经济说明书：经济机制解读、宏观数据与投资工具。视频讲机制，频道追数据，专业站做工具。财经讲人话，看懂钱的流向。',
  'meta.about.title': '关于 — 经济说明书',
  'meta.about.desc':
    '郭超，产品经理出身的经济观察者。经济说明书主理人：视频讲机制，频道追数据，专业站做工具。',

  'home.hello': '你好，我是<em class="accent">郭超</em>。<span class="wave" aria-hidden="true">👋</span>',
  'home.intro':
    '93 年生人，做过 UI 设计师、产品经理、项目经理，兜兜转转，还是最喜欢亲手把想法做成东西的感觉。科技、电子产品、开源和各种新技术，是我戒不掉的热情；代码之外，羽毛球、乒乓球、摄影和一杯好咖啡，也总能让我开心很久。',
  'home.notice':
    '工具都在持续维护。遇到问题或有想法，欢迎随时联系我。',
  'home.writing.title': '最近文章',
  'home.writing.all': '全部文章',

  'writing.h1': '观察',
  'writing.desc': '经济机制、宏观数据与普通人的账本。结论给出数据来源，算不过来的账就明说。',
  'writing.enNotice': '文章以中文撰写，点击标题阅读原文。',
  'writing.prev': '上一页',
  'writing.next': '下一页',
  'writing.page': '第 {current} / {total} 页',

  'about.h1': '关于',
  'about.lede':
    '我是郭超，做过 UI 设计、产品经理和项目经理，习惯把复杂系统拆成能看懂的机制。现在全职做财经内容，站名就叫「经济说明书」：把经济这台机器怎么运转，给普通人讲明白。',
  'about.text1':
    '这里分三层：主站讲机制——钱从哪来、往哪去、卡在哪；Telegram 频道追数据——全球信息差做深度解读，每日宏观经济数据跟着数据走；专业站做工具——宏观经济研究、个人投资平台和 A 股短线终端。',
  'about.text2':
    '我的规矩很简单：一个机制讲透一件事，不堆术语；所有结论给出数据来源和截至日期；取不到数就留空，不编造；站在普通人这边算账。',
  'about.text3': '本站内容为经济机制解读与数据整理，不构成投资建议。工具实验室里的开源小工具，是做财经内容之前和之余顺手做的，免费使用。',
  'about.contact.text': '有想法或建议？欢迎通过 GitHub 联系我：',

  'side.contact': '联系',
  'side.channels': '频道',
  'side.stations': '专业站',
  'footer.disclaimer': '本站内容为经济机制解读与数据整理，不构成投资建议，不承诺任何收益。数据来源：FRED、东方财富等公开渠道。',
  'side.outline': '目录',
  'side.more': '更多',
  'side.source': '本站源码',
  'side.email': '邮箱',
  'side.wechat': '微信',

  'notfound.title': '404 — 经济说明书',
  'notfound.desc': '你要找的页面不存在，或者已经被移动了。',
  'notfound.home': '回到首页',
};

const en: Dict = {
  'nav.skip': 'Skip to content',
  'nav.label': 'Site navigation',
  'nav.home': 'Home',
  'nav.video': 'Videos',
  'nav.data': 'Data & Research',
  'nav.writing': 'Writing',
  'nav.about': 'About',
  'theme.auto': 'Theme: system',
  'theme.light': 'Theme: light',
  'theme.dark': 'Theme: dark',

  'meta.home.title': 'Economy Manual — Economics in plain language',
  'meta.home.desc':
    'Economy Manual: economics mechanisms, macro data and investment tools. Videos for mechanisms, channels for data, stations for tools.',
  'meta.about.title': 'About — Economy Manual',
  'meta.about.desc':
    'Guochao, a product manager turned economics observer. Economy Manual: videos for mechanisms, channels for data, stations for tools.',

  'home.hello': "Hi, I'm <em class='accent'>Guochao</em>. <span class='wave' aria-hidden='true'>👋</span>",
  'home.intro':
    "Born in 1993, I've been a UI designer, a product manager, and a project manager — but what I love most is rolling up my sleeves and turning ideas into things. Tech, gadgets, open source, and every new technology I can get my hands on are passions I can't shake; away from code, badminton, table tennis, photography, and a good cup of coffee never fail to make my day.",
  'home.notice':
    'Everything is actively maintained. Found a bug or have an idea? Feel free to reach out.',
  'home.writing.title': 'Recent writing',
  'home.writing.all': 'All posts',

  'writing.h1': 'Writing',
  'writing.desc': 'Economic mechanisms, macro data and the household ledger. Sources are cited, and when the math does not add up, we say so.',
  'writing.enNotice': 'Posts are written in Chinese — titles link to the Chinese articles.',
  'writing.prev': 'Previous',
  'writing.next': 'Next',
  'writing.page': 'Page {current} of {total}',

  'about.h1': 'About',
  'about.lede':
    "I am Guochao. UI design, product and project management taught me to break complex systems into mechanisms people can follow. Now I make finance content full-time at Economy Manual — an owner's manual for how the economy works.",
  'about.text1':
    'Every tool here grew out of a pain point in my own workflow: I build the small tool I wish existed, polish it until it is genuinely useful, then release it free and open source.',
  'about.text2':
    'From the lightness of a browser extension to the heavy lifting of a desktop app, I aim for "less is more" — the fewest interactions that solve the core problem.',
  'about.text3':
    'Everything is released free and open source, in the hope that it saves you a little time too.',
  'about.contact.text': 'Ideas or feedback? Reach me on GitHub:',

  'side.contact': 'Contact',
  'side.channels': 'Channels',
  'side.stations': 'Stations',
  'footer.disclaimer': 'Economics explainers and data notes only — not investment advice, no returns promised. Sources: FRED, Eastmoney and other public data.',
  'side.outline': 'Outline',
  'side.more': 'More',
  'side.source': 'Site source',
  'side.email': 'Email',
  'side.wechat': 'WeChat',

  'notfound.title': '404 — Economy Manual',
  'notfound.desc': "The page you're looking for doesn't exist or has moved.",
  'notfound.home': 'Back to home',
};

export const ui: Record<Locale, Dict> = { zh, en };
