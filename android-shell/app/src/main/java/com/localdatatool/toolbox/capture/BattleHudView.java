package com.localdatatool.toolbox.capture;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.List;

/**
 * 战斗区「轻量顶栏 + 满宽矩形核心区」原生视图（2027-01-01 二期）。
 *
 * <p>旧的倒三角芯片布局里第一行（名字/性别/等级）抢了主色、第二行属性被挤到右边留白；
 * 现在固定成：</p>
 * <ul>
 *   <li>顶栏（次要参考，11.5sp 灰白）：单行 {@code 精灵名 · ♂/♀ · Lv.xx}，命中时右侧贴紧凑翠绿「命中」；</li>
 *   <li>核心区①：彩色特征徽章带（异色 / 奇异 / 污染 / 炫彩 / 体型 / 声音）放大加粗横向铺排；</li>
 *   <li>核心区②：3 列等宽深色底卡（#14FFFFFF、圆角 8dp、layout_weight=1）：性格 / 高重% / 声音 dB，
 *       小灰标签 + 13.5sp 亮白加粗值，负分贝保留符号（如 -13 dB）。</li>
 * </ul>
 *
 * <p>空态只有一行「等待进入赛季奇遇战…」。{@link NearbyPanelController}（含附近区 / 纯战斗）
 * 与 {@link BattleOverlayController}（无附近数据时的兜底卡）共用同一份视图与口径。</p>
 */
final class BattleHudView extends LinearLayout {

    private static final int COLOR_TOP_LINE = 0xFF94A3B8;
    private static final int COLOR_STAT_BG = 0x14FFFFFF;
    private static final int COLOR_STAT_LABEL = 0xFF94A3B8;
    private static final int COLOR_STAT_VALUE = 0xFFF8FAFC;
    private static final int COLOR_HIT_BG = 0xFF10B981;
    private static final int COLOR_EMPTY = 0xFF94A3B8;
    private static final int CARD_HEIGHT_DP = 58;
    private static final int CARD_GAP_DP = 6;

    private final TextView headline;
    private final TextView hitBadge;
    private final BadgeFlowLayout badgeFlow;
    private final LinearLayout metricsRow;
    private final TextView emptyView;
    private final TextView natureValue;
    private final TextView bodyValue;
    private final TextView voiceValue;
    private String badgeSignature = "";

    BattleHudView(Context context) {
        super(context);
        setOrientation(VERTICAL);
        setLayoutParams(new LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ── 轻量顶栏：精灵名 · 性别 · 等级 + 紧凑「命中」 ─────────────────────
        LinearLayout topBar = new LinearLayout(context);
        topBar.setOrientation(HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);

        headline = new TextView(context);
        headline.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        headline.setTextColor(COLOR_TOP_LINE);
        headline.setTypeface(Typeface.DEFAULT);
        headline.setIncludeFontPadding(false);
        headline.setSingleLine(true);
        headline.setEllipsize(TextUtils.TruncateAt.END);
        topBar.addView(headline, new LinearLayout.LayoutParams(
            0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        hitBadge = new TextView(context);
        hitBadge.setText("命中");
        hitBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f);
        hitBadge.setTextColor(0xFFFFFFFF);
        hitBadge.setTypeface(Typeface.DEFAULT_BOLD);
        hitBadge.setIncludeFontPadding(false);
        hitBadge.setGravity(Gravity.CENTER);
        hitBadge.setPadding(dp(6), dp(2), dp(6), dp(2));
        GradientDrawable hitBg = new GradientDrawable();
        hitBg.setColor(COLOR_HIT_BG);
        hitBg.setCornerRadius(dpF(5));
        hitBadge.setBackground(hitBg);
        hitBadge.setVisibility(GONE);
        LinearLayout.LayoutParams hitParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hitParams.leftMargin = dp(6);
        topBar.addView(hitBadge, hitParams);
        addView(topBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ── 核心区①：彩色特征徽章带 ───────────────────────────────────────
        badgeFlow = new BadgeFlowLayout(context, dp(4), dp(4));
        LinearLayout.LayoutParams badgeParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        badgeParams.topMargin = dp(6);
        badgeFlow.setVisibility(GONE);
        addView(badgeFlow, badgeParams);

        // ── 核心区②：3 列等宽深色底卡 ────────────────────────────────────
        metricsRow = new LinearLayout(context);
        metricsRow.setOrientation(HORIZONTAL);
        metricsRow.setBaselineAligned(false);
        metricsRow.setWeightSum(3f);
        LinearLayout.LayoutParams metricsParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        metricsParams.topMargin = dp(6);

        natureValue = statValue(1);
        bodyValue = statValue(2);
        bodyValue.setLineSpacing(dpF(1), 1f);
        voiceValue = statValue(1);

        metricsRow.addView(statCard("性格", natureValue), statCardParams(0));
        metricsRow.addView(statCard("高/重%", bodyValue), statCardParams(1));
        metricsRow.addView(statCard("声音 dB", voiceValue), statCardParams(2));
        addView(metricsRow, metricsParams);

        // ── 空态：保持单行 ────────────────────────────────────────────────
        emptyView = new TextView(context);
        emptyView.setText(NearbyOverlayModel.HIT_EMPTY_TEXT);
        emptyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        emptyView.setTextColor(COLOR_EMPTY);
        emptyView.setIncludeFontPadding(false);
        emptyView.setSingleLine(true);
        emptyView.setEllipsize(TextUtils.TruncateAt.END);
        addView(emptyView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        bind(null, false);
    }

    /** 绑定当前战斗个体与命中态；null / 空战斗自动落到单行空态。 */
    void bind(NearbyOverlayModel.Battle battle, boolean hit) {
        boolean hasHit = battle != null && !NearbyOverlayModel.battleFields(battle).isEmpty();
        if (!hasHit) {
            headline.setVisibility(GONE);
            hitBadge.setVisibility(GONE);
            badgeFlow.setVisibility(GONE);
            metricsRow.setVisibility(GONE);
            emptyView.setVisibility(VISIBLE);
            if (!badgeSignature.isEmpty()) {
                badgeFlow.removeAllViews();
                badgeSignature = "";
            }
            return;
        }
        emptyView.setVisibility(GONE);
        headline.setVisibility(VISIBLE);
        headline.setText(NearbyOverlayModel.battleHeadline(battle));
        hitBadge.setVisibility(hit ? VISIBLE : GONE);

        List<NearbyOverlayModel.BattleBadge> badges = NearbyOverlayModel.battleBadges(battle);
        StringBuilder signature = new StringBuilder();
        for (NearbyOverlayModel.BattleBadge badge : badges) {
            signature.append(badge.tone).append(':').append(badge.label).append('|');
        }
        String nextSignature = signature.toString();
        if (!nextSignature.equals(badgeSignature)) {
            badgeFlow.removeAllViews();
            for (NearbyOverlayModel.BattleBadge badge : badges) {
                badgeFlow.addView(badgeView(badge));
            }
            badgeSignature = nextSignature;
        }
        badgeFlow.setVisibility(badges.isEmpty() ? GONE : VISIBLE);

        metricsRow.setVisibility(VISIBLE);
        natureValue.setText(NearbyOverlayModel.battleNatureText(battle));
        bodyValue.setText(NearbyOverlayModel.battleBodyLines(battle));
        voiceValue.setText(NearbyOverlayModel.battleVoiceValueText(battle.voiceDb));
    }

    private TextView statValue(int maxLines) {
        TextView view = new TextView(getContext());
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        view.setTextColor(COLOR_STAT_VALUE);
        view.setIncludeFontPadding(false);
        view.setGravity(Gravity.CENTER_HORIZONTAL);
        view.setMaxLines(maxLines);
        if (maxLines == 1) {
            view.setSingleLine(true);
            view.setEllipsize(TextUtils.TruncateAt.END);
        }
        view.setFontFeatureSettings("tnum");
        return view;
    }

    private LinearLayout statCard(String label, TextView value) {
        LinearLayout card = new LinearLayout(getContext());
        card.setOrientation(VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setPadding(dp(4), dp(4), dp(4), dp(4));
        GradientDrawable background = new GradientDrawable();
        background.setColor(COLOR_STAT_BG);
        background.setCornerRadius(dpF(8));
        card.setBackground(background);

        TextView labelView = new TextView(getContext());
        labelView.setText(label);
        labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f);
        labelView.setTextColor(COLOR_STAT_LABEL);
        labelView.setIncludeFontPadding(false);
        labelView.setSingleLine(true);
        labelView.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(labelView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout.LayoutParams valueParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        valueParams.topMargin = dp(2);
        card.addView(value, valueParams);
        return card;
    }

    private LinearLayout.LayoutParams statCardParams(int index) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            0, dp(CARD_HEIGHT_DP), 1f);
        if (index > 0) params.leftMargin = dp(CARD_GAP_DP);
        return params;
    }

    private TextView badgeView(NearbyOverlayModel.BattleBadge badge) {
        TextView chip = new TextView(getContext());
        chip.setText(badge.label);
        chip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        chip.setTextColor(0xFFFFFFFF);
        chip.setTypeface(Typeface.DEFAULT_BOLD);
        chip.setIncludeFontPadding(false);
        chip.setSingleLine(true);
        chip.setPadding(dp(7), dp(3), dp(7), dp(3));
        GradientDrawable background = new GradientDrawable();
        background.setColor(badgeColor(badge.tone));
        background.setCornerRadius(dpF(6));
        chip.setBackground(background);
        return chip;
    }

    private static int badgeColor(String tone) {
        if ("shiny".equals(tone)) return 0xE6D97706;
        if ("exotic".equals(tone)) return 0xE6DB2777;
        if ("pollution".equals(tone)) return 0xE69333EA;
        if ("colorful".equals(tone)) return 0xE60891B2;
        if ("body".equals(tone)) return 0xE6EA580C;
        if ("voice".equals(tone)) return 0xE62563EB;
        return 0xFF28344A;
    }

    private int dp(int value) {
        return Math.round(dpF(value));
    }

    private float dpF(float value) {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    /**
     * 徽章横向流式容器：一行放不下才换行；不依赖 Flexbox 库，避免引入额外依赖。
     * 每个 child 自带内边距，这里只负责横向铺排与行距。
     */
    private static final class BadgeFlowLayout extends ViewGroup {
        private final int gapX;
        private final int gapY;

        BadgeFlowLayout(Context context, int gapX, int gapY) {
            super(context);
            this.gapX = gapX;
            this.gapY = gapY;
        }

        @Override
        protected LayoutParams generateDefaultLayoutParams() {
            return new LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        }

        @Override
        protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            int widthMode = MeasureSpec.getMode(widthMeasureSpec);
            int widthSize = MeasureSpec.getSize(widthMeasureSpec);
            int available = widthMode == MeasureSpec.UNSPECIFIED
                ? Integer.MAX_VALUE
                : Math.max(0, widthSize - getPaddingLeft() - getPaddingRight());
            int childWidthSpec = MeasureSpec.makeMeasureSpec(
                Math.max(0, available == Integer.MAX_VALUE ? 0 : available), MeasureSpec.AT_MOST);
            int childHeightSpec = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED);
            int x = 0;
            int y = 0;
            int rowHeight = 0;
            int usedWidth = 0;
            for (int index = 0; index < getChildCount(); index++) {
                View child = getChildAt(index);
                if (child.getVisibility() == GONE) continue;
                child.measure(childWidthSpec, childHeightSpec);
                int childWidth = child.getMeasuredWidth();
                int childHeight = child.getMeasuredHeight();
                if (x > 0 && x + childWidth > available) {
                    usedWidth = Math.max(usedWidth, x - gapX);
                    x = 0;
                    y += rowHeight + gapY;
                    rowHeight = 0;
                }
                x += childWidth + gapX;
                rowHeight = Math.max(rowHeight, childHeight);
            }
            usedWidth = Math.max(usedWidth, x > 0 ? x - gapX : 0);
            int height = getPaddingTop() + getPaddingBottom() + y + rowHeight;
            int width = widthMode == MeasureSpec.UNSPECIFIED
                ? getPaddingLeft() + getPaddingRight() + Math.min(usedWidth, available)
                : widthSize;
            setMeasuredDimension(resolveSize(width, widthMeasureSpec),
                resolveSize(height, heightMeasureSpec));
        }

        @Override
        protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
            int available = Math.max(0, right - left - getPaddingLeft() - getPaddingRight());
            int x = 0;
            int y = 0;
            int rowHeight = 0;
            int originX = getPaddingLeft();
            int originY = getPaddingTop();
            for (int index = 0; index < getChildCount(); index++) {
                View child = getChildAt(index);
                if (child.getVisibility() == GONE) continue;
                int childWidth = child.getMeasuredWidth();
                int childHeight = child.getMeasuredHeight();
                if (x > 0 && x + childWidth > available) {
                    x = 0;
                    y += rowHeight + gapY;
                    rowHeight = 0;
                }
                child.layout(originX + x, originY + y,
                    originX + x + childWidth, originY + y + childHeight);
                x += childWidth + gapX;
                rowHeight = Math.max(rowHeight, childHeight);
            }
        }
    }
}
