export type BlockSide = 'flat' | 'convex' | 'standing';

export type DivinationResultType = 'sheng' | 'xiao' | 'yin' | 'li';

export type DivinationMode = 'single' | 'three_sheng';

export type WoodFinish = 'vermilion' | 'camphor' | 'ebony';

export type CameraPreset = 'angled' | 'top' | 'closeup';

export type ThrowPhase = 'idle_held' | 'lifting' | 'tossing' | 'settling' | 'settled';

export interface DeityOption {
  id: string;
  name: string;
  title: string;
  domain: string;
}

export interface ThrowOutcome {
  type: DivinationResultType;
  leftSide: BlockSide;
  rightSide: BlockSide;
  guidance: string;
}

export interface ThrowRecord {
  id: string;
  timestamp: number;
  result: DivinationResultType;
  leftSide: BlockSide;
  rightSide: BlockSide;
  deityId: string;
  deityName: string;
  question: string;
  mode: DivinationMode;
}

export interface DivinationMeta {
  type: DivinationResultType;
  title: string;
  alias: string;
  faceDescription: string;
  summary: string;
  accentHex: string;
  guidancePool: string[];
}

export const DEITIES: DeityOption[] = [
  {
    id: 'mazu',
    name: '天上聖母 媽祖',
    title: '慈悲護佑',
    domain: '平安、出行、家宅、諸事祈願',
  },
  {
    id: 'guangong',
    name: '關聖帝君',
    title: '忠義明斷',
    domain: '事業、商務、決策、正財求運',
  },
  {
    id: 'tudigong',
    name: '福德正神 土地公',
    title: '守土招財',
    domain: '財運、店鋪、居家安寧、日常順遂',
  },
  {
    id: 'yuelao',
    name: '月下老人',
    title: '千里紅線',
    domain: '姻緣、感情、人際貴人、復合求緣',
  },
  {
    id: 'wenchang',
    name: '文昌帝君',
    title: '功名開智',
    domain: '考試、升學、職涯證照、文運順遂',
  },
];

export const QUICK_QUESTIONS: string[] = [
  '近期這項決定是否合宜順利？',
  '這段感情與緣分是否值得繼續前行？',
  '近期事業轉職或合作是否會有好結果？',
  '此次考試或計畫準備方向是否妥當？',
  '家人與自身近期是否平安順遂？',
];

export const WOOD_FINISHES: { id: WoodFinish; label: string; swatch: string }[] = [
  { id: 'vermilion', label: '傳統朱漆', swatch: '#A91F1A' },
  { id: 'camphor', label: '原木樟香', swatch: '#9E683B' },
  { id: 'ebony', label: '古壇玄木', swatch: '#352622' },
];

export const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'angled', label: '經典斜角' },
  { id: 'top', label: '俯視全覽' },
  { id: 'closeup', label: '近觀筊面' },
];

export const DIVINATION_META: Record<DivinationResultType, DivinationMeta> = {
  sheng: {
    type: 'sheng',
    title: '聖筊',
    alias: '允筊 · 一平一凸',
    faceDescription: '一陽面（平）朝上，一陰面（凸）朝上',
    summary: '神明應允、所求可行、陰陽調和之吉象',
    accentHex: '#D99B38',
    guidancePool: [
      '陰陽和合，神明欣然應允。此事順應時勢，可依心中所念踏實前行。',
      '一平一凸乃成聖筊，代表方向明確且得護佑，宜把握機緣、莫生疑慮。',
      '神明首肯所請之事，氣運漸開。按部就班推動，必有圓滿回響。',
      '所稟之事已獲應允，心存正念與善意而行，自有貴人相助。',
    ],
  },
  xiao: {
    type: 'xiao',
    title: '笑筊',
    alias: '笑杯 · 兩面皆平',
    faceDescription: '兩片皆為陽面（平面）朝上',
    summary: '神明含笑不語，宜釐清問題或稍待時機',
    accentHex: '#C7A97C',
    guidancePool: [
      '神明莞爾一笑：或許心中早有定見，抑或問題尚不夠具體，不妨重新梳理後再稟報。',
      '兩陽皆現為笑筊，代表此事尚有變數或條件未明，建議將時間、選項說得更清楚後再求一筊。',
      '神明笑而不答，意在提醒勿過於焦急，先靜心觀察局勢再作定奪。',
      '此問可能涵蓋數件事，傳統禮俗講究「一事一問」，整理思緒後重新誠心請示更佳。',
    ],
  },
  yin: {
    type: 'yin',
    title: '陰筊',
    alias: '蓋杯 · 兩面皆凸',
    faceDescription: '兩片皆為陰面（凸背）朝上',
    summary: '神明不允、時機未熟或此路不宜',
    accentHex: '#B84A39',
    guidancePool: [
      '兩陰相覆為陰筊，代表神明不贊同現行做法，建議暫緩腳步、重新評估風險。',
      '此刻時機或條件尚未成熟，勉強前行恐添波折，不妨另尋他法或改日再議。',
      '神明以蓋杯示警，意在護佑免受無謂損耗，先守成沉澱方為上策。',
      '所請之事未得應允，建議反觀初衷與細節，調整方向後再作考量。',
    ],
  },
  li: {
    type: 'li',
    title: '立筊',
    alias: '站杯 · 奇緣顯靈',
    faceDescription: '筊杯直立於地，極為罕見之殊勝吉象',
    summary: '百年難遇之立筊奇景，神明特別垂示',
    accentHex: '#E5B454',
    guidancePool: [
      '極為罕見的「立筊」現世！傳統民間視為神明顯靈與特別關注，誠心感念並靜觀後續機緣。',
      '筊杯穩立不倒，乃殊勝吉兆。神明已深知心中所願，請保持敬畏與善念，靜候佳音。',
    ],
  },
};

export function pickGuidance(type: DivinationResultType): string {
  const pool = DIVINATION_META[type].guidancePool;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function rollAuthenticOutcome(allowStanding = true): ThrowOutcome {
  // Traditional fair probabilities:
  // Rare 立筊 (standing): 0.6%
  // Remaining 99.4% split authentically: 50% 聖筊, 25% 笑筊, 25% 陰筊
  const miracleRoll = Math.random();
  if (allowStanding && miracleRoll < 0.006) {
    const leftStands = Math.random() < 0.5;
    const otherSide: BlockSide = Math.random() < 0.5 ? 'flat' : 'convex';
    return {
      type: 'li',
      leftSide: leftStands ? 'standing' : otherSide,
      rightSide: leftStands ? otherSide : 'standing',
      guidance: pickGuidance('li'),
    };
  }

  const leftSide: BlockSide = Math.random() < 0.5 ? 'flat' : 'convex';
  const rightSide: BlockSide = Math.random() < 0.5 ? 'flat' : 'convex';

  let type: DivinationResultType;
  if (leftSide !== rightSide) {
    type = 'sheng';
  } else if (leftSide === 'flat') {
    type = 'xiao';
  } else {
    type = 'yin';
  }

  return {
    type,
    leftSide,
    rightSide,
    guidance: pickGuidance(type),
  };
}
