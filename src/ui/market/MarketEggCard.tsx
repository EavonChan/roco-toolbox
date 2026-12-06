import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../primitives/Button';
import { ModalSurface } from '../primitives/ModalSurface';
import { EggArt, EggMedals } from '../plan/EggStockPanel';
import { hasParents, type MarketEgg } from './marketModel';

/**
 * 集市蛋卡片（2026-12-06 卡片移植，设计稿：`原型/蛋卡片-市集编辑器-2026-12-06.html`）。
 *
 * 卡面固定元素顺序（原型「卡面十项」+ 亲本）：
 * 头像 → 名字 → 亲本 → 奖牌 → 性格 → 尺寸 → 蛋重 → 声音 → 所有者 → 按钮 → 价格。
 *
 * 版式与原型一致：每个元素按 `EGG_CARD_OFFSETS` 绝对定位，尺寸 / 蛋重 / 声音是三列 30px 数据列；
 * 卡片本体高度不写死——`useLayoutEffect` 量出最低底边再 +5 写回，加元素不会把内容挤出去。
 * 两列网格由父组件负责（这里只管单卡）。
 */

/** 主题色与数据字号沿用原型变量：数据列固定 30px，数值紧贴单位不空格（放得下「1.18kg」）。 */
export const EGG_CARD_DATA_COLUMN = 30;
/** 量不到高度时（例如无头环境）用的兜底卡高。 */
export const EGG_CARD_MIN_HEIGHT = 250;

/** 每个卡面元素的左上角偏移（px），对应原型拖动后的位置。 */
export const EGG_CARD_OFFSETS = {
  avatar: { left: 10, top: 10 },
  name: { left: 66, top: 8 },
  parents: { left: 66, top: 30 },
  medals: { left: 66, top: 54 },
  nature: { left: 10, top: 74 },
  size: { left: 10, top: 98 },
  weight: { left: 46, top: 98 },
  voice: { left: 82, top: 98 },
  owner: { left: 10, top: 130 },
  acts: { left: 10, top: 150 },
  price: { left: 10, top: 220 },
} as const;

type PartName = keyof typeof EGG_CARD_OFFSETS;

export interface MarketEggCardProps {
  egg: MarketEgg;
  /** 蛋名（物种名）；卡面与亲本弹窗标题共用。 */
  name: string;
  sellerName: string;
  /** 缺 = 待定价。 */
  price?: number;
  /** 有在途订单：购买置灰。 */
  ordered: boolean;
  /** 自己的挂单：购买置灰。 */
  own: boolean;
  /** 不能买的原因（按钮 title）。 */
  buyTitle?: string;
  busy?: boolean;
  onBuy: () => void;
  /** 自己的蛋还没定价时给「定价」入口；不传 = 不渲染。 */
  onSetPrice?: () => void;
  onAddToCart: () => void;
}

/** 蛋高 / 蛋重 / 分贝的卡面口径：缺就写「—」，不补默认值。 */
const sizeText = (cm?: number): string =>
  typeof cm === 'number' && Number.isFinite(cm) ? `${(cm / 100).toFixed(2)}m` : '—';
const weightText = (grams?: number): string =>
  typeof grams === 'number' && Number.isFinite(grams) ? `${(grams / 1000).toFixed(2)}kg` : '—';
const voiceText = (db?: number): string =>
  typeof db === 'number' && Number.isFinite(db) ? `${db > 0 ? '+' : ''}${db}dB` : '—';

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
  onSetPrice,
  onAddToCart,
}: MarketEggCardProps) {
  const [parentsOpen, setParentsOpen] = useState(false);
  const [cardHeight, setCardHeight] = useState(EGG_CARD_MIN_HEIGHT);
  const partRefs = useRef(new Map<string, HTMLElement | null>());

  // 量「最低底边 + 5」写回卡高：多加一行（例如亲本按钮）不会把价格挤出卡外。
  // 量不到（无头环境全 0）时退回兜底高度，避免高度变成 5px。
  useLayoutEffect(() => {
    let bottom = 0;
    partRefs.current.forEach((element) => {
      if (!element) return;
      bottom = Math.max(bottom, element.offsetTop + element.offsetHeight);
    });
    const next = bottom > 0 ? Math.ceil(bottom + 5) : EGG_CARD_MIN_HEIGHT;
    setCardHeight((current) => (current === next ? current : next));
  });

  const part = (
    key: PartName,
    testId: string,
    node: ReactNode,
    extra?: { width?: number; right?: number },
  ) => {
    const offset = EGG_CARD_OFFSETS[key];
    return (
      <div
        key={key}
        data-part={key}
        data-testid={testId}
        ref={(element) => {
          partRefs.current.set(key, element);
        }}
        style={{
          position: 'absolute',
          left: offset.left,
          top: offset.top,
          ...(extra?.width == null ? {} : { width: extra.width }),
          ...(extra?.right == null ? {} : { right: extra.right }),
        }}
      >
        {node}
      </div>
    );
  };

  const stat = (label: string, value: string) => (
    <span className="block" style={{ width: EGG_CARD_DATA_COLUMN }}>
      <span className="block text-[8.5px] leading-[13px] text-slate-400">{label}</span>
      <b className="block whitespace-nowrap text-[9.5px] font-semibold leading-[13px] tabular-nums text-slate-700">
        {value}
      </b>
    </span>
  );

  return (
    <article
      data-testid="market-egg-card"
      data-egg-id={egg.id}
      data-price={price == null ? '' : price}
      data-own={own ? 'true' : 'false'}
      data-ordered={ordered ? 'true' : 'false'}
      data-nature={egg.nature}
      className="relative w-full rounded-xl border border-slate-200 bg-white"
      style={{ height: cardHeight }}
    >
      {part(
        'avatar',
        'market-egg-avatar',
        <EggArt
          eggGameId={egg.eggGameId}
          name={name}
          size={48}
          kind={egg.kind}
          itemConfId={egg.itemConfId}
        />,
      )}
      {part(
        'name',
        'market-egg-name',
        <strong className="block truncate text-[12px] font-bold leading-4 text-slate-900">{name}</strong>,
        { right: 10 },
      )}
      {hasParents(egg)
        ? part(
            'parents',
            'market-egg-parents',
            <button
              type="button"
              onClick={() => setParentsOpen(true)}
              className="min-h-[20px] whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[9.5px] font-semibold text-emerald-700"
            >
              查看亲本
            </button>,
          )
        : null}
      {part('medals', 'market-egg-medals', <EggMedals body={egg.body} voice={egg.voice} />, { right: 10 })}
      {part(
        'nature',
        'market-egg-nature',
        <span className="inline-flex max-w-full truncate rounded-full bg-emerald-50 px-1.5 text-[10px] font-semibold leading-[15px] text-emerald-700">
          {egg.nature || '—'}
        </span>,
      )}
      {part('size', 'market-egg-size', stat('尺寸', sizeText(egg.heightCm)), {
        width: EGG_CARD_DATA_COLUMN,
      })}
      {part('weight', 'market-egg-weight', stat('重量', weightText(egg.weightGrams)), {
        width: EGG_CARD_DATA_COLUMN,
      })}
      {part('voice', 'market-egg-voice', stat('声音', voiceText(egg.voiceDb)), {
        width: EGG_CARD_DATA_COLUMN,
      })}
      {part(
        'owner',
        'market-egg-owner',
        <span className="block truncate text-[9.5px] text-slate-500">
          所有者 <b className="font-semibold text-slate-600">{sellerName}</b>
        </span>,
        { right: 10 },
      )}
      {part(
        'acts',
        'market-egg-acts',
        <div className="flex w-full flex-col gap-1">
          <button
            type="button"
            data-testid="market-add-cart"
            data-egg-id={egg.id}
            onClick={onAddToCart}
            className="min-h-[28px] w-full rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-[10.5px] font-semibold text-emerald-700"
          >
            加入购物车
          </button>
          {price == null ? (
            onSetPrice ? (
              <Button
                size="sm"
                className="w-full"
                data-testid="market-set-price"
                data-egg-id={egg.id}
                disabled={busy}
                onClick={onSetPrice}
              >
                定价
              </Button>
            ) : (
              <Button size="sm" className="w-full" data-testid="market-buy" data-egg-id={egg.id} disabled title="待定价">
                购买
              </Button>
            )
          ) : (
            <Button
              size="sm"
              className="w-full"
              data-testid="market-buy"
              data-egg-id={egg.id}
              disabled={ordered || own || busy}
              title={buyTitle}
              onClick={onBuy}
            >
              购买
            </Button>
          )}
        </div>,
        { right: 10 },
      )}
      {part(
        'price',
        'market-egg-price',
        price == null ? (
          <span className="inline-flex rounded bg-amber-50 px-1 text-[10px] leading-4 text-amber-700">待定价</span>
        ) : (
          <span className="inline-flex items-baseline gap-0.5 text-emerald-700">
            <b className="text-[15px] font-extrabold leading-none tabular-nums">{price}</b>
            <span className="text-[9.5px] text-emerald-500">积分</span>
          </span>
        ),
      )}

      {parentsOpen ? (
        <ModalSurface
          open
          title={`亲本 · ${name}`}
          placement="dialog"
          testId="market-egg-parents-dialog"
          onClose={() => setParentsOpen(false)}
        >
          <div className="flex flex-col gap-2 p-3">
            <p data-testid="market-egg-parent-mother" className="text-[11px] text-slate-600">
              母 <b className="font-semibold text-slate-800">{egg.parents?.mother || '—'}</b>
            </p>
            <p data-testid="market-egg-parent-father" className="text-[11px] text-slate-600">
              父 <b className="font-semibold text-slate-800">{egg.parents?.father || '—'}</b>
            </p>
          </div>
        </ModalSurface>
      ) : null}
    </article>
  );
}
