import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type RefObject,
} from 'react';
import { Button } from '../primitives/Button';
import { ModalSurface } from '../primitives/ModalSurface';
import { EggArt, EggMedals } from '../plan/EggStockPanel';
import { PairingPetCard, type PairCardPet } from '../NestPlanCard';
import type { EggParentsInfo } from '../../shared/eggMatching';
import type { MarketEgg } from './marketModel';

/**
 * 集市悬浮窗里的一颗蛋卡片（2026-12-06，蛋卡片·市集版，第五段：逐元素对齐原型）。
 *
 * **唯一依据**：`原型/蛋卡片-市集编辑器-2026-12-06.html`（= 提交 `0dcd15a` 那份用户认可的实现）。
 * 原型不是「竖排居中一列」，而是：元素仍按正常文档流排（头像 → 名字 → 查看亲本 → 奖牌 →
 * 性格 → 尺寸 / 重量 / 声音三行 → 所有者 → 按钮 → 价格），
 * 每个元素再用 `transform: translate(x px, y px) scale(s)` 挪到用户调好的位置
 * （原型 SEED_OFF，244-249 行），三行数据另有 `width: 30px` 的列宽（SEED_BOX，250 行）。
 * 卡片高度也不是内容高度：原型量所有元素的最低底边 + 2（362-405 行 paint()）；这里取
 * 「最低底边 + 5、其中含 3px 底部间距」——比原型多 3px，是用户明确要求的底部间距，
 * 同样用 `useLayoutEffect` 实测后写回 `height`。注意：卡高由这段计算决定，
 * 改 padding-bottom 不会影响卡高。
 *
 * 所以：**位移不是绝对坐标，是相对流位置的偏移**——想让卡片「整齐」得先改原型，别在这里排齐。
 *
 * 本分支只把「页面契约」接到同一批元素上（属性 / 条件文案 / 弹层），**DOM 与 className 不动**：
 * 1. 页面传的是 `egg / name / sellerName / price? / ordered / own / buyTitle? / busy?` 等，
 *    函数开头映射成旧文件用的局部变量，JSX 里的引用与旧文件一致；
 * 2. 卡面 id 与本分支 `MarketPage.test.tsx` 的 `data-part` 约定对齐（属性，不影响布局）；
 * 3. 「加入购物车」仍是占位：产品还没有购物车，点了只给「购物车暂未开放」，不建购物车；
 * 4. 声音三级兜底（2026-12-08 标注）：有数值写 `+100dB`；档位写成 `+100` / `-100` 也写成分贝；
 *    只有「婉转声 / 粗嗓门」这种档位文字就原样显示（**不编数字**）；都没有才「—」。
 */
export interface MarketEggCardProps {
  egg: MarketEgg;
  /** 蛋名字：集市按物种聚合，这里就是物种名。 */
  name: string;
  /** 卖家名，卡面写「所有者 xxx」，不带 @。 */
  sellerName: string;
  /** 上架价格（上架必须带价；在售卡一定有值）。 */
  price: number;
  /** 有在途订单：购买置灰。 */
  ordered: boolean;
  /** 自己的上架：购买置灰。 */
  own: boolean;
  /** 不能买的原因（按钮 title）。 */
  buyTitle?: string;
  busy?: boolean;
  onBuy: () => void;
  /** 「加入购物车」占位回调：产品还没有购物车，页面只提示「购物车暂未开放」。 */
  onAddToCart: () => void;
  /** 完整亲本数据（含个体三维）：亲本弹窗复用家园配窝卡 */
  parentDetails?: EggParentsInfo;
}

const NO_PARENT_GROUPS: ReadonlySet<number> = new Set();

/** 卡面元素（= 原型 PARTS，233 行）。也是量高度时扫的 `[data-part]` 集合。 */
export type EggCardPart =
  | 'avatar'
  | 'name'
  | 'parents'
  | 'medals'
  | 'nature'
  | 'size'
  | 'weight'
  | 'voice'
  | 'owner'
  | 'acts'
  | 'price';

export interface EggCardOffset {
  x: number;
  y: number;
  s: number;
}

/**
 * 逐字照抄原型 `SEED_OFF`（`原型/蛋卡片-市集编辑器-2026-12-06.html` 244-249 行）。
 * 数值即「相对流位置的偏移」；改版式先改原型，再同步这里。
 */
export const EGG_CARD_OFFSETS: Record<EggCardPart, EggCardOffset> = {
  avatar: { x: -61, y: 3, s: 1 },
  name: { x: -56, y: 0, s: 1 },
  medals: { x: -26, y: -41, s: 1 },
  nature: { x: -25, y: -80, s: 1 },
  size: { x: 58, y: -97, s: 1 },
  weight: { x: 58, y: -96, s: 1 },
  voice: { x: 58, y: -94, s: 1 },
  owner: { x: 28, y: -93, s: 1 },
  price: { x: 56, y: -128, s: 1 },
  acts: { x: 14, y: -68, s: 1 },
  parents: { x: -56, y: 17, s: 1 },
};

/**
 * 原型 `SEED_BOX`（250 行）：尺寸 / 重量 / 声音是三列 30px 宽的数据列，
 * 数字会溢出列外——这是用户自己调出来的效果，别加宽、别改三行对齐方式。
 */
export const EGG_CARD_COLUMN_WIDTH = 30;

/** 缺失数据的统一占位（不编值）。 */
const DASH = '—';

const isNumber = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** 尺寸：cm → 米，保留 2 位（本分支口径 `0.92m`）；没有就「—」。 */
export const heightText = (heightCm?: number): string =>
  isNumber(heightCm) ? `${(heightCm / 100).toFixed(2)}m` : DASH;

/** 重量：g → kg，保留 2 位（本分支口径 `1.18kg`）；没有就「—」。 */
export const weightText = (weightGrams?: number): string =>
  isNumber(weightGrams) ? `${(weightGrams / 1000).toFixed(2)}kg` : DASH;

/** 声音数值：本分支口径 `+100dB`（正数带 +，0 不带符号）；没有数值返回 null。 */
export const voiceDbText = (voiceDb?: number): string | null =>
  isNumber(voiceDb) ? `${voiceDb > 0 ? '+' : ''}${voiceDb}dB` : null;

/**
 * 声音显示（2026-12-08 标注）：卡面以前只认 `voiceDb`，蛋上只有档位文字时这一列就显示「—」。
 * 按三级兜底、**不编数据**：
 * 1. 有数值 → `+100dB`（沿用 `voiceDbText`）；
 * 2. 没数值但档位写成 `+100` / `-100` → 也写成 `+100dB` / `-100dB`；
 * 3. 只有档位文字（婉转声 / 粗嗓门）→ 原样显示；
 * 4. 都没有（含库存里表示「没声音」的 `unknown` 哨兵）才「—」。
 */
export const voiceText = (voice?: string, voiceDb?: number): string => {
  const db = voiceDbText(voiceDb);
  if (db) return db;
  const raw = voice?.trim() ?? '';
  if (!raw || raw === 'unknown') return DASH;
  if (/^[+-]?\d+$/.test(raw)) return voiceDbText(Number(raw)) ?? DASH;
  return raw;
};

/**
 * 奖牌只看文字；没有文字、只有数值时按原型口径反推（>=100 婉转声 / <=-100 粗嗓门，
 * 原型 306 行），中间值不出奖牌。
 */
export const medalVoiceLabel = (voice: string, voiceDb?: number): string => {
  if (voice) return voice;
  if (!isNumber(voiceDb)) return '';
  if (voiceDb >= 100) return '婉转声';
  if (voiceDb <= -100) return '粗嗓门';
  return '';
};

/** 有任何一个亲本才出「查看亲本」；两项都空就不渲染，也不占位。 */
export const hasParents = (parents?: { mother?: string; father?: string }): boolean =>
  Boolean(parents?.mother || parents?.father);

/** 元素位移样式：原型 tf()/styleOf() 同款 `translate(x, y) scale(s)`。 */
const styleOfPart = (part: EggCardPart, prefix = ''): CSSProperties => {
  const offset = EGG_CARD_OFFSETS[part];
  return { transform: `${prefix}translate(${offset.x}px, ${offset.y}px) scale(${offset.s})` };
};

/**
 * 「查看亲本」在原型里是 `position:absolute`（CSS 73 行）：不占流、水平居中在正文顶部，
 * 再叠 -56 / +20 的位移。这里显式写成 left:50% + translate(-50%) 复现同一静态位置。
 */
const parentsStyle = (): CSSProperties => ({
  position: 'absolute',
  left: '50%',
  top: 0,
  ...styleOfPart('parents', 'translate(-50%, 0) '),
});

/**
 * 卡片高度：原型的算法是「量所有 `[data-part]` 的最低底边 + 2」写回 height（362-405 行）。
 * 这里用「最低底边 + 5」，多出的 3px 就是用户要的卡片底部间距；只改 padding-bottom 不起作用。
 * 没有布局环境（jsdom）时量到 0，就不设高度、退回内容高度，测试不受影响。
 */
function useMeasuredHeight(): RefObject<HTMLDivElement> {
  const cardRef = useRef<HTMLDivElement>(null);
  const measure = useCallback(() => {
    const card = cardRef.current;
    if (!card) return;
    const cardTop = card.getBoundingClientRect().top;
    let lowest = 0;
    card.querySelectorAll<HTMLElement>('[data-part]').forEach((part) => {
      const rect = part.getBoundingClientRect();
      lowest = Math.max(lowest, rect.bottom - cardTop);
    });
    if (lowest > 10) card.style.height = `${Math.ceil(lowest + 5)}px`;
  }, []);
  // 名字 / 亲本 / 声音 / 价格一变，版面就变；每次渲染后重算一次最省事。
  useLayoutEffect(measure);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);
  return cardRef;
}

export function MarketEggCard({
  egg,
  name,
  sellerName,
  price,
  ordered,
  own,
  buyTitle,
  busy = false,
  onBuy,
  onAddToCart,
  parentDetails,
}: MarketEggCardProps): ReactElement {
  const cardRef = useMeasuredHeight();
  const [parentsOpen, setParentsOpen] = useState(false);

  // ↓↓↓ 本分支页面契约 → 旧文件局部变量（JSX 里照旧引用这些名字，不改结构） ↓↓↓
  const listingId = egg.id;
  const eggGameId = egg.eggGameId;
  const body = egg.body;
  const voice = egg.voice;
  const voiceDb = egg.voiceDb;
  const nature = egg.nature;
  const special = egg.kind !== 'ordinary';
  const heightCm = egg.heightCm;
  const weightGrams = egg.weightGrams;
  const parents = egg.parents;
  const parentCards: Array<{ key: string; gender: '母' | '公'; pet: PairCardPet }> = [];
  const pushParent = (parent: EggParentsInfo['mother'] | undefined, gender: '母' | '公') => {
    if (!parent) return;
    const voiceDb = parent.voice === '婉转声' ? 100 : parent.voice === '粗嗓门' ? -100 : null;
    parentCards.push({
      key: `${gender}-${parent.id || parent.name}`,
      gender,
      pet: {
        key: parent.id || parent.name,
        gameId: parent.gameId ?? null,
        name: parent.name,
        gender,
        nature: parent.nature,
        medalBody: parent.body || null,
        voiceDb,
        individualBonuses: parent.individualBonuses,
      },
    });
  };
  pushParent(parentDetails?.mother, '母');
  for (const father of parentDetails?.fathers ?? []) pushParent(father, '公');
  if (parentCards.length === 0) {
    if (parents?.mother) {
      parentCards.push({ key: 'mother-name', gender: '母', pet: { key: 'mother-name', gameId: null, name: parents.mother, gender: '母', nature: '' } });
    }
    if (parents?.father) {
      parentCards.push({ key: 'father-name', gender: '公', pet: { key: 'father-name', gameId: null, name: parents.father, gender: '公', nature: '' } });
    }
  }
  const onCart = onAddToCart;
  const onOpenParents = (): void => setParentsOpen(true);

  const rows: Array<[EggCardPart, string, string]> = [
    ['size', '尺寸', heightText(heightCm)],
    ['weight', '重量', weightText(weightGrams)],
    ['voice', '声音', voiceText(voice, voiceDb)],
  ];

  return (
    <article
      ref={cardRef}
      data-testid="market-egg-card"
      data-listing-id={listingId}
      data-egg-id={egg.id}
      data-price={price == null ? '' : price}
      data-own={own ? 'true' : 'false'}
      data-ordered={ordered ? 'true' : 'false'}
      data-nature={nature}
      data-sold={ordered ? 'true' : 'false'}
      className={`relative grid grid-cols-1 content-start justify-items-center gap-[6px] rounded-[14px] border border-[#e2e8f0] bg-white px-[15px] pb-[16px] pt-[4px] text-center ${
        ordered ? 'opacity-[0.82]' : ''
      }`}
    >
      <div
        data-part="avatar"
        data-testid="market-egg-avatar"
        style={styleOfPart('avatar')}
        className="relative inline-flex shrink-0"
      >
        <EggArt eggGameId={eggGameId} name={name} size={48} kind={special ? 'special' : 'ordinary'} />
      </div>

      <div className="relative flex min-w-0 max-w-full flex-col items-center gap-px">
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-1.5">
          <strong
            data-part="name"
            data-testid="market-egg-name"
            style={styleOfPart('name')}
            className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-bold leading-[1.25]"
          >
            {name}
          </strong>
        </div>

        {hasParents(parents) ? (
          <button
            type="button"
            data-part="parents"
            data-testid="market-egg-parents"
            onClick={onOpenParents}
            style={parentsStyle()}
            className="min-h-[20px] whitespace-nowrap rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2 text-[10px] font-semibold text-[#047857]"
          >
            查看亲本
          </button>
        ) : null}

        <span
          data-part="medals"
          data-testid="market-egg-medals"
          style={styleOfPart('medals')}
          className="inline-flex max-w-full items-center justify-center"
        >
          <EggMedals body={body} voice={medalVoiceLabel(voice, voiceDb)} />
        </span>

        {nature ? (
          <span
            data-part="nature"
            data-testid="market-egg-nature"
            style={styleOfPart('nature')}
            className="inline-flex max-w-full items-center justify-center rounded-full bg-[#ecfdf5] px-1.5 text-[10px] font-semibold leading-[15px] whitespace-nowrap text-[#047857]"
          >
            {nature}
          </span>
        ) : null}

        <ul
          data-testid="market-egg-stats"
          className="m-0 flex w-full max-w-[250px] list-none flex-col gap-0 p-0 text-[10px] leading-[1.35] text-[#64748b]"
        >
          {rows.map(([part, label, value]) => (
            <li
              key={part}
              data-part={part}
              data-testid={`market-egg-${part}`}
              style={{ ...styleOfPart(part), width: EGG_CARD_COLUMN_WIDTH }}
              className="flex items-baseline justify-between gap-[10px] whitespace-nowrap"
            >
              <span className="text-[#94a3b8]">{label}</span>
              <b className="font-semibold tabular-nums text-[#334155]">{value}</b>
            </li>
          ))}
        </ul>

        <p
          data-part="owner"
          data-testid="market-egg-owner"
          style={styleOfPart('owner')}
          className="inline-flex max-w-full items-center gap-1 text-[10px] text-[#64748b]"
        >
          {'所有者 '}
          <b data-testid="market-egg-owner-name" className="font-semibold text-[#334155]">
            {sellerName || DASH}
          </b>
        </p>

        <div
          data-part="acts"
          data-testid="market-egg-acts"
          style={styleOfPart('acts')}
          className="flex w-full items-center justify-center gap-[6px]"
        >
          <Button
            size="sm"
            variant="secondary"
            data-testid="market-cart"
            disabled={ordered}
            onClick={onCart}
            className="!border-[#a7f3d0] !bg-[#ecfdf5] !px-2 !text-[11px] !font-semibold !text-[#047857] !whitespace-nowrap !min-h-[26px]"
          >
            <span data-testid="market-add-cart">加入购物车</span>
          </Button>
          <Button
            size="sm"
            data-testid="market-buy"
            data-listing-id={listingId}
            data-egg-id={egg.id}
            disabled={ordered || own || busy}
            title={ordered ? '已被下单' : buyTitle}
            onClick={onBuy}
            className="!px-2 !text-[11px] !font-semibold !whitespace-nowrap !min-h-[26px]"
          >
            购买
          </Button>
        </div>
      </div>

      <div className="col-span-full flex flex-col items-stretch pt-[2px]">
        <span
          data-part="price"
          data-testid="market-egg-price"
          style={styleOfPart('price')}
          className="inline-flex items-baseline justify-center gap-[2px] whitespace-nowrap text-[#047857] tabular-nums"
        >
          <b data-testid="market-price-value" className="text-[15px] font-extrabold leading-none">
            {price}
          </b>
          <span className="text-[9.5px] text-emerald-500">积分</span>
        </span>
      </div>

      {parentsOpen ? (
        <ModalSurface
          open
          title={`亲本 · ${name}`}
          placement="dialog"
          testId="market-egg-parents-dialog"
          onClose={() => setParentsOpen(false)}
        >
          <div className="flex flex-wrap items-stretch justify-center gap-2 p-1" data-testid="market-egg-parents-content">
            <div data-testid="market-egg-parent-mother" className="w-[10rem] max-w-full shrink-0">
              {parentCards.filter((card) => card.gender === '母').map(({ key, pet }) => (
                <PairingPetCard key={key} pet={pet} collectedGroupIds={NO_PARENT_GROUPS} home testId="market-egg-parent-card" />
              ))}
              {parentCards.every((card) => card.gender !== '母') ? <p className="text-[10px] text-slate-500">母 {DASH}</p> : null}
            </div>
            <div data-testid="market-egg-parent-father" className="flex max-w-full flex-wrap justify-center gap-2">
              {parentCards.filter((card) => card.gender === '公').map(({ key, pet }) => (
                <div key={key} className="w-[10rem] max-w-full shrink-0">
                  <PairingPetCard pet={pet} collectedGroupIds={NO_PARENT_GROUPS} home testId="market-egg-parent-card" />
                </div>
              ))}
              {parentCards.every((card) => card.gender !== '公') ? <p className="text-[10px] text-slate-500">父 {DASH}</p> : null}
            </div>
          </div>
        </ModalSurface>
      ) : null}
    </article>
  );
}
