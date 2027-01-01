package com.localdatatool.toolbox.capture;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.SpannableString;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.ReplacementSpan;
import android.text.style.StyleSpan;
import android.util.TypedValue;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 战斗采集悬浮球（系统级，2026-11-08）。
 *
 * 网页里的元素只能在应用内显示；玩家切到游戏后要看提醒，必须由壳自己用
 * {@link WindowManager} 画一层 {@code TYPE_APPLICATION_OVERLAY} 窗口，浮在其它应用上方。
 *
 * 分工：
 * - 网页（BattleHudOrb）负责解码战斗帧、判断是否命中目标，把状态推过来；
 * - 这里只做展示：圆形小球（默认深灰 / 命中变红 + 呼吸）、点击展开详情、拖动并记住位置。
 *
 * 位置存在 SharedPreferences，下次采集 / 重启应用都还在原处。
 * 没有「显示在其他应用上层」权限时不会 addView（Android 8+ 会直接抛异常），
 * 而是回 {@code need-permission}，让网页给出授权入口。
 */
public final class BattleOverlayController {

    private static final String PREFS = "battle-overlay";
    private static final String KEY_X = "x";
    private static final String KEY_Y = "y";
    /** 长按隐藏后的状态存档：重开 App / 重新采集都保持隐藏，直到用户在附近页点「显示悬浮球」 */
    private static final String KEY_HIDDEN = "hidden";
    private static final String CARD_TITLE = "战斗采集 · 赛季奇遇";
    private static final String EMPTY_HINT = "等待进入赛季奇遇战…";

    /** 深色半透明 HUD 卡片配色（2027-01-01 HUD v2） */
    private static final int COLOR_CARD_BG = 0xE6161B26;
    private static final int COLOR_CARD_STROKE = 0x2EFFFFFF;
    private static final int COLOR_CARD_STROKE_HIT = 0xFF34D399;
    private static final int COLOR_TITLE = 0xFF94A3B8;
    private static final int COLOR_PRIMARY_BG = 0xFF28344A;
    private static final int COLOR_PRIMARY_TEXT = 0xFFF8FAFC;
    private static final int COLOR_CHIP_BG = 0xFF232C3D;
    private static final int COLOR_CHIP_TEXT = 0xFFE2E8F0;
    private static final int COLOR_MUTED_BG = 0x991E2534;
    private static final int COLOR_MUTED_TEXT = 0xFF64748B;
    private static final int COLOR_HOT_BG = 0xE6D97706;
    private static final int COLOR_HOT_TEXT = 0xFFFFFFFF;
    private static final int COLOR_TONE_SHINY_BG = 0xE6D97706;
    private static final int COLOR_TONE_EXOTIC_BG = 0xE6DB2777;
    private static final int COLOR_TONE_POLLUTION_BG = 0xE69333EA;
    private static final int COLOR_TONE_COLORFUL_BG = 0xE60891B2;
    private static final int COLOR_TONE_BODY_BG = 0xE6EA580C;
    private static final int COLOR_TONE_VOICE_BG = 0xE62563EB;
    private static final int COLOR_TONE_HIT_BG = 0xFF10B981;
    private static final int COLOR_EMPTY_TEXT = 0xFF94A3B8;
    /** 悬浮球外圈呼吸灯环颜色（原图标完全不变）：战斗命中目标翠绿 / 强提醒玫瑰红 */
    private static final int COLOR_RING_GREEN = 0xFF34D399;
    private static final int COLOR_RING_RED = 0xFFF43F5E;
    private static final long HIT_PULSE_DURATION_MS = 1100L;

    private static final int ORB_DP = 52;
    /**
     * 图标本体缩放（2026-11-10 定稿 0.85）：只缩画面，不缩触摸热区。
     * 球窗口仍是 {@link #ORB_DP}（52dp 热区），靠内边距把图标等比收进 0.85 倍的空间，
     * 拖动、夹取、命中染色都不受影响。
     */
    private static final float ORB_ICON_SCALE = 0.85f;
    /** 详情卡固定宽度（2026-11-13）：320dp ≈ 375 屏的 85%，13sp 的第一排标签正好排满。 */
    private static final int CARD_WIDTH_DP = 320;
    private static final int EDGE_DP = 8;
    private static final int DRAG_SLOP_DP = 8;
    /** 长按判定：按住 500ms 且位移不超过 slop 才算长按隐藏，超过按拖动处理 */
    private static final long LONG_PRESS_MS = 500L;
    /**
     * 拖拽结束吸边阈值（2026-11-28 修正口径）：球的**可见边缘**距屏幕左右边缘 8dp 以内就吸附到该边
     * （旧版按球心判定，球被夹在屏内时永远达不到，实际从未吸附）。只对齐 x，保留原来的上下位置。
     */
    private static final int SNAP_THRESHOLD_DP = 8;
    /** 吸附后多久没有操作开始半透明（常量，方便以后调）。 */
    private static final long SNAP_FADE_DELAY_MS = 3000L;
    /** 吸附静置后的透明度：50%。 */
    private static final float SNAP_IDLE_ALPHA = 0.5f;

    private final Activity activity;
    private final WindowManager windowManager;
    private final SharedPreferences prefs;
    private final DisplayManager displayManager;

    /** 展开面板（附近 + 命中区）；球的拖动 / 夹取 / 避让仍由本类负责（2026-11-08） */
    private final NearbyPanelController nearbyPanel;
    private View orb;
    private BreathingRingView hitRingView;
    private ValueAnimator hitAnimator;
    private boolean hitActive;
    private int activeRingColor = COLOR_RING_GREEN;
    private WindowManager.LayoutParams orbParams;
    private LinearLayout card;
    private GradientDrawable cardBackground;
    private TextView hitBadgeView;
    private WindowManager.LayoutParams cardParams;
    private TextView fieldsView1;
    private TextView fieldsView2;
    /** 卡片内容宽（px，已扣掉左右内边距） */
    private int cardContentWidth;
    private JSONObject lastPayload;

    /** 拖动状态：down 时的原始坐标与球当时的左上角 */
    private float downRawX;
    private float downRawY;
    private int startX;
    private int startY;
    private boolean dragged;
    /** 本次按下是否已经触发长按隐藏（触发后抬手不再当点击） */
    private boolean longPressed;
    /** 当前吸附到哪一侧：0 未吸附，1 左边缘，2 右边缘（面板按它决定向左 / 向右展开） */
    private int snappedSide;
    /** 手指是否正按在球上：按着的时候不做半透明 */
    private boolean pressed;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable longPressHide = () -> {
        if (dragged || orb == null) return;
        longPressed = true;
        setOrbHidden(true);
    };
    /** 吸附后 3 秒无操作：图标降到 50%；命中强提醒时不淡出；任何按下都会立刻恢复 100%。 */
    private final Runnable snapFade = () -> {
        if (orb == null || pressed || snappedSide == 0 || hitActive) return;
        orb.setAlpha(SNAP_IDLE_ALPHA);
    };
    /** 点击球的回调；面板侧接管展开逻辑时设置，默认展开内置的命中卡。 */
    private TapListener tapListener;

    /** 点击球（非拖动）的回调。 */
    public interface TapListener { void onTap(); }

    /**
     * 设置点击回调。面板侧实现自己的展开逻辑时用它接管，**不需要改拖动/位置代码**。
     * 传 null 恢复默认（展开内置命中卡）。
     */
    public void setTapListener(TapListener listener) { this.tapListener = listener; }

    public BattleOverlayController(Activity activity) {
        this.activity = activity;
        // 必须用 Application 的 WindowManager：Activity 的 WindowManager 带着 Activity 窗口令牌，
        // 窗口会被限制在 Activity 自己的显示区域里（竖屏宽度），横屏游戏里就表现为「只能拖到左半屏」。
        Context appContext = activity.getApplicationContext();
        this.windowManager = (WindowManager) appContext.getSystemService(Context.WINDOW_SERVICE);
        this.prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.displayManager = (DisplayManager) appContext.getSystemService(Context.DISPLAY_SERVICE);
        this.nearbyPanel = new NearbyPanelController(activity);
        // 附近面板接管点击：有附近数据就展开面板（命中区 + 地图 + 列表），
        // 没推过数据时仍是原来的命中卡，球的拖动 / 位置代码不动。
        setTapListener(() -> {
            if (nearbyPanel.hasNearbyData()) {
                removeCard();
                // 展开前把球当前坐标同步过去，面板按「球在哪侧就从另一侧展开」定默认落点
                syncPanelAnchor();
                nearbyPanel.toggle();
            } else {
                toggleCard();
            }
        });
        if (displayManager != null) {
            displayManager.registerDisplayListener(displayListener, new Handler(Looper.getMainLooper()));
        }
    }

    /**
     * 横竖屏切换 / 折叠屏展开时重新夹位置并让卡片重新避让（2026-11-08）。
     *
     * Activity 在后台（用户在游戏里）时也要响应旋转，所以监听的是显示服务，而不是 Activity 的配置变化。
     */
    private final DisplayManager.DisplayListener displayListener = new DisplayManager.DisplayListener() {
        @Override public void onDisplayAdded(int displayId) { }
        @Override public void onDisplayRemoved(int displayId) { }
        @Override public void onDisplayChanged(int displayId) {
            if (displayId != Display.DEFAULT_DISPLAY) return;
            if (orbParams != null) {
                clampToScreen(orbParams);
                safeUpdate(orb, orbParams);
                syncPanelAnchor();
            }
            placeCard();
            Point screen = screenSize();
            nearbyPanel.onScreenChanged(screen.x, screen.y);
        }
    };

    /** 有没有「显示在其他应用上层」权限。 */
    public boolean canDraw() {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(activity);
    }

    /**
     * 网页推来最新状态。
     *
     * @return {@code ok} 已显示 / 已隐藏；{@code need-permission} 需要用户授权
     */
    public String update(JSONObject payload) {
        lastPayload = payload;
        boolean visible = payload != null && payload.optBoolean("visible", false);
        nearbyPanel.updateBattle(payload);
        if (!canDraw()) {
            removeAll();
            return visible || nearbyPanel.nearbyVisible() ? "need-permission" : "ok";
        }
        if (!visible) {
            removeCard();
            if (!nearbyPanel.nearbyVisible()) removeAll();
            return "ok";
        }
        render(payload);
        return "ok";
    }

    /**
     * 网页推来「附近」面板数据（含 panels 配置）。
     * 只负责显隐与转发，球的绘制仍走 {@link #update}。
     */
    public String updateNearby(JSONObject payload) {
        if (!canDraw()) {
            nearbyPanel.updateNearby(payload);
            removeAll();
            return "need-permission";
        }
        nearbyPanel.updateNearby(payload);
        if (!nearbyPanel.nearbyVisible()) {
            boolean battleVisible = lastPayload != null && lastPayload.optBoolean("visible", false);
            if (!battleVisible) removeAll();
            return "ok";
        }
        // 附近数据到了就以面板为准，旧命中卡不再叠在球旁边
        removeCard();
        if (orb == null && !readOrbHidden()) addOrb();
        refreshOrbRing();
        syncPanelAnchor();
        return "ok";
    }

    /** 用户从系统设置页回来：如果还在采集，把上次的状态重新画上去。 */
    public void onResume() {
        if (lastPayload != null) update(lastPayload);
        nearbyPanel.reapply();
        if (nearbyPanel.nearbyVisible() && orb == null && !readOrbHidden() && canDraw()) addOrb();
    }

    /** 跳系统设置授予悬浮窗权限。 */
    public String requestPermission() {
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + activity.getPackageName()));
            activity.startActivity(intent);
            return "";
        } catch (Exception error) {
            return "无法打开悬浮窗权限设置，请到系统设置里手动开启";
        }
    }

    public void destroy() {
        main.removeCallbacks(longPressHide);
        main.removeCallbacks(snapFade);
        stopHitAnimator();
        if (displayManager != null) displayManager.unregisterDisplayListener(displayListener);
        removeAll();
        nearbyPanel.release();
        lastPayload = null;
    }

    private void render(JSONObject payload) {
        if (orb == null && !readOrbHidden()) addOrb();
        if (orb == null) return;
        boolean hit = payload.optBoolean("hit", false);
        refreshOrbRing();
        syncPanelAnchor();
        if (card != null && fieldsView1 != null && fieldsView2 != null) {
            applyCardHitStyle(hit);
            JSONArray fields = payload.optJSONArray("fields");
            fieldsView1.setText(buildFields(fields, 1));
            fieldsView2.setText(buildFields(fields, 2));
            fieldsView1.setVisibility(fieldsView1.getText().length() == 0 ? View.GONE : View.VISIBLE);
            fieldsView2.setVisibility(fieldsView2.getText().length() == 0 ? View.GONE : View.VISIBLE);
            // 换个体后高度会变（第二排可能换行 / 变空），要重新测量并算避让位置
            placeCard();
        }
    }

    private void addOrb() {
        int size = dp(ORB_DP);
        FrameLayout container = new FrameLayout(activity);
        container.setClipChildren(false);
        container.setClipToPadding(false);

        // 底层：外圈呼吸灯环（仅命中目标时绘制，原图标本身保持不变）
        BreathingRingView ring = new BreathingRingView(activity);
        container.addView(ring, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // 上层：小布助手原图标，按 ORB_ICON_SCALE 居中缩进，绝不加染色滤镜
        ImageView iconView = new ImageView(activity);
        iconView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        try {
            iconView.setImageDrawable(activity.getApplicationInfo().loadIcon(activity.getPackageManager()));
        } catch (Exception ignored) {
            // 拿不到图标就留空球，不影响点击与拖动
        }
        int iconInset = Math.round(size * (1f - ORB_ICON_SCALE) / 2f);
        iconView.setPadding(iconInset, iconInset, iconInset, iconInset);
        container.addView(iconView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        hitRingView = ring;
        orb = container;

        orbParams = new WindowManager.LayoutParams(
            size, size,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        orbParams.gravity = Gravity.TOP | Gravity.START;
        orbParams.x = prefs.getInt(KEY_X, -1);
        orbParams.y = prefs.getInt(KEY_Y, -1);
        applyStartPosition(orbParams);
        // 上次退出时就停在边上：按存档位置恢复吸附状态，3 秒无操作照样半透明
        snappedSide = snapSideOf(orbParams);

        orb.setOnTouchListener(this::onTouch);
        scheduleSnapFade();
        try {
            windowManager.addView(orb, orbParams);
        } catch (Exception error) {
            orb = null;
            hitRingView = null;
            orbParams = null;
            return;
        }
        if (hitActive) startHitAnimator();
    }

    /** 综合战斗命中与附近强提醒，统一驱动悬浮球外圈绿/红呼吸灯环。 */
    private void refreshOrbRing() {
        boolean battleHit = (lastPayload != null && lastPayload.optBoolean("hit", false))
            || nearbyPanel.isBattleHit();
        String tone = NearbyOverlayModel.resolveAlertTone(
            battleHit,
            nearbyPanel.hasNearbyAlert() ? 1 : 0,
            nearbyPanel.alertTone());
        if ("green".equals(tone)) {
            setRingAlert(true, COLOR_RING_GREEN);
        } else if ("red".equals(tone)) {
            setRingAlert(true, COLOR_RING_RED);
        } else {
            setRingAlert(false, COLOR_RING_GREEN);
        }
    }

    private boolean onTouch(View view, MotionEvent event) {
        if (orbParams == null) return false;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downRawX = event.getRawX();
                downRawY = event.getRawY();
                startX = orbParams.x;
                startY = orbParams.y;
                dragged = false;
                longPressed = false;
                // 按下立刻恢复不透明，并取消「3 秒无操作」的半透明排期
                pressed = true;
                main.removeCallbacks(snapFade);
                view.setAlpha(1f);
                main.postDelayed(longPressHide, LONG_PRESS_MS);
                return true;
            case MotionEvent.ACTION_MOVE: {
                float dx = event.getRawX() - downRawX;
                float dy = event.getRawY() - downRawY;
                // 手指抖动不算拖动，否则想点开详情会变成挪球
                if (!dragged && Math.hypot(dx, dy) < dp(DRAG_SLOP_DP)) return true;
                dragged = true;
                // 拖动中视为「已脱离吸附」：保持 100% 不透明，松手后再按新位置判定
                if (snappedSide != 0) {
                    snappedSide = 0;
                    main.removeCallbacks(snapFade);
                }
                main.removeCallbacks(longPressHide);
                orbParams.x = startX + Math.round(dx);
                orbParams.y = startY + Math.round(dy);
                clampToScreen(orbParams);
                safeUpdate(orb, orbParams);
                syncPanelAnchor();
                placeCard();
                return true;
            }
            case MotionEvent.ACTION_UP: {
                main.removeCallbacks(longPressHide);
                pressed = false;
                if (longPressed) return true;
                orbParams.x = startX + Math.round(event.getRawX() - downRawX);
                orbParams.y = startY + Math.round(event.getRawY() - downRawY);
                clampToScreen(orbParams);
                // 拖动结束才做吸边判定：只对齐 x，y 保持用户松手时的位置
                if (dragged) snappedSide = snapSideOf(orbParams);
                safeUpdate(orb, orbParams);
                syncPanelAnchor();
                scheduleSnapFade();
                if (dragged) {
                    prefs.edit().putInt(KEY_X, orbParams.x).putInt(KEY_Y, orbParams.y).apply();
                    placeCard();
                } else if (tapListener != null) {
                    tapListener.onTap();
                } else {
                    toggleCard();
                }
                return true;
            }
            case MotionEvent.ACTION_CANCEL:
                main.removeCallbacks(longPressHide);
                pressed = false;
                dragged = false;
                longPressed = false;
                scheduleSnapFade();
                return true;
            default:
                return false;
        }
    }

    private void toggleCard() {
        if (card != null) {
            removeCard();
        } else {
            addCard();
        }
    }

    private void addCard() {
        if (card != null || orbParams == null) return;

        boolean hit = lastPayload != null && lastPayload.optBoolean("hit", false);
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable background = new GradientDrawable();
        background.setColor(COLOR_CARD_BG);
        background.setCornerRadius(dpF(14));
        background.setStroke(dp(1), COLOR_CARD_STROKE);
        cardBackground = background;
        layout.setBackground(background);
        layout.setPadding(dp(12), dp(10), dp(12), dp(12));

        // 标题栏：左侧柔和标题，右侧命中目标翠绿徽章
        LinearLayout header = new LinearLayout(activity);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);

        TextView title = new TextView(activity);
        title.setText(CARD_TITLE);
        title.setTextColor(COLOR_TITLE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
            0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        header.addView(title, titleParams);

        TextView badge = new TextView(activity);
        badge.setText("命中目标");
        badge.setTextColor(Color.WHITE);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setIncludeFontPadding(false);
        badge.setPadding(dp(7), dp(3), dp(7), dp(3));
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(COLOR_TONE_HIT_BG);
        badgeBg.setCornerRadius(dpF(6));
        badge.setBackground(badgeBg);
        hitBadgeView = badge;
        header.addView(badge);
        layout.addView(header, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        applyCardHitStyle(hit);

        // 两行信息层级（2027-01-01 HUD v2）：
        // 第一行：游戏内对照（精灵名 / 性别 / 等级）
        // 第二行：小助手额外价值（稀有/变异彩色徽章 / 性格 / 声音 / 身高体重）
        JSONArray fields = lastPayload == null ? null : lastPayload.optJSONArray("fields");
        int cardWidth = cardBoxWidth();
        cardContentWidth = Math.max(0, cardWidth - dp(12) * 2);
        fieldsView1 = buildFieldsView(cardContentWidth, buildFields(fields, 1), 6, 13.5f);
        fieldsView2 = buildFieldsView(cardContentWidth, buildFields(fields, 2), 4, 12.5f);
        layout.addView(fieldsView1);
        layout.addView(fieldsView2);

        cardParams = new WindowManager.LayoutParams(
            cardWidth, WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        cardParams.gravity = Gravity.TOP | Gravity.START;

        card = layout;
        try {
            windowManager.addView(card, cardParams);
        } catch (Exception error) {
            card = null;
            cardBackground = null;
            hitBadgeView = null;
            fieldsView1 = null;
            fieldsView2 = null;
            return;
        }
        placeCard();
    }

    private void applyCardHitStyle(boolean hit) {
        if (cardBackground != null) {
            cardBackground.setStroke(
                hit ? Math.max(1, Math.round(dpF(1.5f))) : dp(1),
                hit ? COLOR_CARD_STROKE_HIT : COLOR_CARD_STROKE);
        }
        if (hitBadgeView != null) {
            hitBadgeView.setVisibility(hit ? View.VISIBLE : View.GONE);
        }
    }

    /** 单排字段 TextView：加足上下安全留白，彻底避免 ChipSpan 最后一行底部被裁半截。 */
    private TextView buildFieldsView(int maxWidth, CharSequence text, int topMarginDp, float textSizeSp) {
        TextView view = new TextView(activity);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, textSizeSp);
        view.setTextColor(COLOR_CHIP_TEXT);
        view.setIncludeFontPadding(false);
        view.setLineSpacing(dpF(6), 1f);
        view.setPadding(0, dp(3), 0, dp(4));
        view.setMaxWidth(maxWidth);
        view.setText(text);
        if (text.length() == 0) view.setVisibility(View.GONE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(topMarginDp);
        view.setLayoutParams(params);
        return view;
    }

    /**
     * 详情卡（没有附近数据时的兜底）贴在球的另一侧，尽量不挡球、也不出屏。
     *
     * <p>只做一条规则：球在左半屏就贴右侧，在右半屏就贴左侧；横向仍重叠时改到球的上方 / 下方。
     * 不再逐级试位置的「智能避让」（用户反馈效果差、还容易盖住球）。</p>
     */
    private void placeCard() {
        if (card == null || cardParams == null || orbParams == null) return;
        Point screen = screenSize();
        int gap = dp(EDGE_DP);
        int width = cardWidth();
        int height = cardHeight(width);
        int[] position = OverlayGeometry.oppositeOfBall(
            width, height,
            orbParams.x, orbParams.y, orbParams.width, orbParams.height,
            screen.x, screen.y, gap);
        cardParams.x = position[0];
        cardParams.y = position[1];
        safeUpdate(card, cardParams);
    }

    /**
     * 卡片固定宽度：320dp；屏幕更窄时退回「屏宽 − 48dp」的上限保护
     * （两侧各留 8dp 边距 + 悬浮球的可视余地）。
     */
    private int cardBoxWidth() {
        return Math.min(dp(CARD_WIDTH_DP), Math.max(dp(180), screenSize().x - dp(48)));
    }

    /**
     * 卡片真实宽度。宽度是固定值，addView 后 / measure 前仍主动量一次，
     * 避免避让把还没布局的卡片当成 0 宽处理。
     */
    private int cardWidth() {
        if (card == null) return cardBoxWidth();
        if (card.getWidth() > 0) return card.getWidth();
        card.measure(
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        return Math.max(card.getMeasuredWidth(), dp(120));
    }

    /**
     * 卡片真实高度：每次按最新内容实时测量（不再沿用旧的 getHeight()），
     * 避免从空态切到多行徽章时把高度算短导致定位偏移或底行被裁。
     */
    private int cardHeight(int width) {
        if (card == null) return dp(120);
        card.measure(
            View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        return Math.max(card.getMeasuredHeight() + dp(2), dp(60));
    }

    /**
     * 隐藏 / 显示悬浮球（1.3.6）：长按球 500ms 隐藏，附近页的「显示悬浮球」恢复。
     * 隐藏只是摘掉窗口，采集照常跑；状态写进 SharedPreferences，重开 App 仍然隐藏。
     */
    public String setOrbHidden(boolean hidden) {
        prefs.edit().putBoolean(KEY_HIDDEN, hidden).apply();
        if (hidden) {
            removeCard();
            nearbyPanel.remove();
            removeOrb();
            return "ok";
        }
        if (orb == null && canDraw()) {
            addOrb();
            if (lastPayload != null) render(lastPayload);
        }
        return "ok";
    }

    /** 悬浮球当前是否被用户隐藏（网页用它决定按钮文案）。 */
    public boolean readOrbHidden() {
        return prefs.getBoolean(KEY_HIDDEN, false);
    }

    private void setRingAlert(boolean active, int ringColor) {
        hitActive = active;
        activeRingColor = ringColor;
        if (hitRingView != null) {
            hitRingView.setRingColor(ringColor);
        }
        if (active) {
            // 强提醒时保持原图标不变，在外圈叠加柔和绿/红呼吸灯环，并恢复不透明让提醒清晰可见
            main.removeCallbacks(snapFade);
            if (orb != null) orb.setAlpha(1f);
            startHitAnimator();
        } else {
            stopHitAnimator();
            scheduleSnapFade();
        }
    }

    private void startHitAnimator() {
        if (hitRingView == null) return;
        hitRingView.setRingColor(activeRingColor);
        hitRingView.setActive(true);
        if (hitAnimator != null && hitAnimator.isRunning()) return;
        hitAnimator = ValueAnimator.ofFloat(0f, 1f);
        hitAnimator.setDuration(HIT_PULSE_DURATION_MS);
        hitAnimator.setRepeatCount(ValueAnimator.INFINITE);
        hitAnimator.setRepeatMode(ValueAnimator.REVERSE);
        hitAnimator.setInterpolator(new AccelerateDecelerateInterpolator());
        hitAnimator.addUpdateListener(animation -> {
            if (hitRingView != null) {
                hitRingView.setPulse((Float) animation.getAnimatedValue());
            }
        });
        hitAnimator.start();
    }

    private void stopHitAnimator() {
        if (hitAnimator != null) {
            hitAnimator.cancel();
            hitAnimator.removeAllUpdateListeners();
            hitAnimator = null;
        }
        if (hitRingView != null) {
            hitRingView.setActive(false);
        }
    }

    private static int chipBackgroundOf(boolean primary, boolean hot, String tone) {
        if (primary) return COLOR_PRIMARY_BG;
        if ("shiny".equals(tone)) return COLOR_TONE_SHINY_BG;
        if ("exotic".equals(tone)) return COLOR_TONE_EXOTIC_BG;
        if ("pollution".equals(tone)) return COLOR_TONE_POLLUTION_BG;
        if ("colorful".equals(tone)) return COLOR_TONE_COLORFUL_BG;
        if ("body".equals(tone)) return COLOR_TONE_BODY_BG;
        if ("voice".equals(tone)) return COLOR_TONE_VOICE_BG;
        if ("hit".equals(tone)) return COLOR_TONE_HIT_BG;
        if ("muted".equals(tone)) return COLOR_MUTED_BG;
        return hot ? COLOR_HOT_BG : COLOR_CHIP_BG;
    }

    private static int chipForegroundOf(boolean primary, boolean hot, String tone) {
        if (primary) return COLOR_PRIMARY_TEXT;
        if ("muted".equals(tone)) return COLOR_MUTED_TEXT;
        if ("shiny".equals(tone) || "exotic".equals(tone) || "pollution".equals(tone)
            || "colorful".equals(tone) || "body".equals(tone) || "voice".equals(tone)
            || "hit".equals(tone)) {
            return Color.WHITE;
        }
        return hot ? COLOR_HOT_TEXT : COLOR_CHIP_TEXT;
    }

    /**
     * 详情字段：按两行层级与语义色调（tone）渲染圆角芯片；自然流式换行，留足间距。
     */
    private CharSequence buildFields(JSONArray fields, int row) {
        SpannableStringBuilder builder = new SpannableStringBuilder();
        int count = 0;
        if (fields != null) {
            for (int index = 0; index < fields.length(); index++) {
                JSONObject field = fields.optJSONObject(index);
                if (field == null) continue;
                if (field.optInt("row", 1) != row) continue;
                String value = field.optString("text", "");
                if (value.isEmpty()) continue;
                boolean primary = field.optBoolean("primary", false);
                boolean hot = field.optBoolean("hot", false);
                String tone = field.optString("tone", "");
                int bg = chipBackgroundOf(primary, hot, tone);
                int fg = chipForegroundOf(primary, hot, tone);
                boolean bold = primary || hot
                    || "shiny".equals(tone) || "exotic".equals(tone) || "pollution".equals(tone)
                    || "colorful".equals(tone) || "body".equals(tone) || "voice".equals(tone)
                    || "hit".equals(tone);

                if (count > 0) {
                    int gapStart = builder.length();
                    builder.append(' ');
                    builder.setSpan(new GapSpan(dp(5)), gapStart, gapStart + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                }
                int start = builder.length();
                builder.append(value);
                int end = builder.length();
                if (bold) {
                    builder.setSpan(new StyleSpan(Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                }
                builder.setSpan(
                    new ChipSpan(bg, fg, dpF(6), dp(7), dp(3)),
                    start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                count++;
            }
        }
        if (count == 0) {
            if (row == 2) return "";
            SpannableString text = new SpannableString(EMPTY_HINT);
            text.setSpan(new ForegroundColorSpan(COLOR_EMPTY_TEXT), 0, EMPTY_HINT.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            return text;
        }
        return builder;
    }

    /** 把球当前屏幕坐标同步给面板：面板展开时按「贴球展开」自动落点，并跟着球移动（2026-11-28）。 */
    private void syncPanelAnchor() {
        if (orbParams == null) return;
        Point screen = screenSize();
        nearbyPanel.setOrbRect(orbParams.x, orbParams.y, orbParams.width, screen.x, screen.y);
    }

    /**
     * 吸边判定（2026-11-28 修）：按球的**可见边缘**距屏幕左右边缘 8dp 以内判定。
     *
     * <p>旧口径用球心距边 8dp；但球被 {@code clampToScreen} 完整夹在屏内，球心离边至少半个球宽，
     * 条件永远不成立（吸附 / 向左展开的分支从没执行过）。改成看可见边缘后，球贴边才会真的吸附。
     * 只改 x、不动 y，所以吸附本身不会让球上下跳。</p>
     *
     * @return 0 未吸附，1 左边缘，2 右边缘
     */
    private int snapSideOf(WindowManager.LayoutParams params) {
        Point screen = screenSize();
        int[] snapped = OverlayGeometry.snapToEdge(
            params.x, params.width, screen.x, dp(SNAP_THRESHOLD_DP));
        params.x = snapped[0];
        return snapped[1];
    }

    /** 吸附且 3 秒无操作后半透明；没吸附或正处于命中强提醒时立刻恢复 100%。 */
    private void scheduleSnapFade() {
        main.removeCallbacks(snapFade);
        if (orb == null) return;
        if (snappedSide == 0 || hitActive) {
            orb.setAlpha(1f);
            return;
        }
        main.postDelayed(snapFade, SNAP_FADE_DELAY_MS);
    }

    private void removeAll() {
        nearbyPanel.remove();
        removeCard();
        removeOrb();
    }

    private void removeCard() {
        if (card == null) return;
        try {
            windowManager.removeView(card);
        } catch (Exception ignored) {
            // Activity 已销毁 / 窗口已不在：忽略
        }
        card = null;
        cardBackground = null;
        hitBadgeView = null;
        fieldsView1 = null;
        fieldsView2 = null;
    }

    private void removeOrb() {
        stopHitAnimator();
        if (orb == null) return;
        main.removeCallbacks(snapFade);
        snappedSide = 0;
        pressed = false;
        try {
            windowManager.removeView(orb);
        } catch (Exception ignored) {
            // 同上
        }
        orb = null;
        hitRingView = null;
        orbParams = null;
    }

    private void safeUpdate(View view, WindowManager.LayoutParams params) {
        if (view == null || params == null) return;
        try {
            windowManager.updateViewLayout(view, params);
        } catch (Exception ignored) {
            // 窗口还没加上 / 已移除：下次位置变化时再更新
        }
    }

    @SuppressWarnings("deprecation")
    Point screenSize() {
        // 悬浮窗的坐标是「整块屏幕」，不是 Activity 的窗口。Activity 退到后台后
        // getCurrentWindowMetrics 可能还停在旋转前的尺寸（横屏时只有左半屏能拖动、
        // 卡片避让到中间），所以直接问显示服务要当前旋转下的真实屏幕尺寸。
        Display display = displayManager == null ? null : displayManager.getDisplay(Display.DEFAULT_DISPLAY);
        if (display == null) {
            display = Build.VERSION.SDK_INT >= 30 ? activity.getDisplay() : windowManager.getDefaultDisplay();
        }
        if (display != null) {
            Point real = new Point();
            display.getRealSize(real);
            if (real.x > 0 && real.y > 0) return real;
        }
        if (Build.VERSION.SDK_INT >= 30) {
            Rect bounds = windowManager.getCurrentWindowMetrics().getBounds();
            return new Point(bounds.width(), bounds.height());
        }
        Point size = new Point();
        windowManager.getDefaultDisplay().getSize(size);
        return size;
    }

    /**
     * 首次显示：没存过位置才放到右侧偏下；存过就只夹到屏幕内。
     *
     * 这里必须和拖动分开写——旧版把「越界」和「没位置」都当成 x<0 处理，
     * 结果拖到左边缘时小球会瞬间跳到右侧默认位置。
     */
    private void applyStartPosition(WindowManager.LayoutParams params) {
        if (params.x >= 0 && params.y >= 0) {
            clampToScreen(params);
            return;
        }
        Point screen = screenSize();
        int[] position = OverlayGeometry.startPosition(
            params.width, params.height, screen.x, screen.y, dp(16), 0.42f);
        params.x = position[0];
        params.y = position[1];
        clampToScreen(params);
    }

    /** 把球夹进屏幕（不留边距，允许贴到 0）。 */
    private void clampToScreen(WindowManager.LayoutParams params) {
        Point screen = screenSize();
        int[] position = OverlayGeometry.clamp(
            params.x, params.y, params.width, params.height, screen.x, screen.y, 0);
        params.x = position[0];
        params.y = position[1];
    }

    private static int overlayType() {
        return Build.VERSION.SDK_INT >= 26
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;
    }

    private int dp(int value) {
        return Math.round(dpF(value));
    }

    private float dpF(float value) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, activity.getResources().getDisplayMetrics());
    }

    /**
     * 悬浮球外圈绿/红平滑呼吸灯环（2027-01-01）：叠加在小布助手原图标外圈，
     * 命中/强提醒时以平滑透明度 + 微幅缩放做呼吸脉动，未提醒时不绘制。
     */
    private static final class BreathingRingView extends View {

        private final Paint haloPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint ringPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private boolean active;
        private float pulse;
        private int ringColor = COLOR_RING_GREEN;

        BreathingRingView(Context context) {
            super(context);
            haloPaint.setStyle(Paint.Style.STROKE);
            haloPaint.setColor(ringColor);
            ringPaint.setStyle(Paint.Style.STROKE);
            ringPaint.setColor(ringColor);
        }

        void setRingColor(int color) {
            if (ringColor == color) return;
            ringColor = color;
            haloPaint.setColor(color);
            ringPaint.setColor(color);
            if (active) invalidate();
        }

        void setActive(boolean next) {
            if (active == next && !next) return;
            active = next;
            if (!next) pulse = 0f;
            invalidate();
        }

        void setPulse(float value) {
            pulse = value;
            invalidate();
        }

        @Override
        protected void onDetachedFromWindow() {
            active = false;
            pulse = 0f;
            super.onDetachedFromWindow();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            if (!active) return;
            float cx = getWidth() / 2f;
            float cy = getHeight() / 2f;
            float minSide = Math.min(getWidth(), getHeight());
            if (minSide <= 0f) return;

            float density = getResources().getDisplayMetrics().density;
            float haloStroke = 3.5f * density;
            float ringStroke = 2.2f * density;
            float maxRadius = minSide / 2f - haloStroke / 2f - 0.5f * density;
            float minRadius = maxRadius - 2.2f * density;
            float radius = minRadius + (maxRadius - minRadius) * pulse;

            haloPaint.setStrokeWidth(haloStroke);
            haloPaint.setAlpha(Math.round((0.18f + 0.30f * pulse) * 255));
            canvas.drawCircle(cx, cy, radius, haloPaint);

            ringPaint.setStrokeWidth(ringStroke);
            ringPaint.setAlpha(Math.round((0.60f + 0.40f * pulse) * 255));
            canvas.drawCircle(cx, cy, radius - 0.8f * density, ringPaint);
        }
    }

    /** 芯片间距用的空隙：占一个空格位置，但不画任何东西，宽度由调用方算好。 */
    private static final class GapSpan extends ReplacementSpan {

        private final int width;

        GapSpan(int width) {
            this.width = width;
        }

        @Override
        public int getSize(Paint base, CharSequence text, int start, int end, Paint.FontMetricsInt metrics) {
            return width;
        }

        @Override
        public void draw(Canvas canvas, CharSequence text, int start, int end, float x,
                         int top, int y, int bottom, Paint base) {
            // 只有宽度，没有内容
        }
    }

    /**
     * 圆角标签背景：给一段文字画底色，与网页的 chip 一致。
     *
     * 垂直方向按字体基线做对称扩展（{@code ascent - paddingVertical} ~
     * {@code descent + paddingVertical}），所以无论行高怎么变，
     * 文字都落在底色正中间；同时 {@link #getSize} 把这段高度写回
     * {@link Paint.FontMetricsInt}，否则底色会盖到相邻两行上。
     */
    private static final class ChipSpan extends ReplacementSpan {

        private final int background;
        private final int foreground;
        private final float radius;
        private final int paddingHorizontal;
        private final int paddingVertical;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        ChipSpan(int background, int foreground, float radius, int paddingHorizontal, int paddingVertical) {
            this.background = background;
            this.foreground = foreground;
            this.radius = radius;
            this.paddingHorizontal = paddingHorizontal;
            this.paddingVertical = paddingVertical;
        }

        @Override
        public int getSize(Paint base, CharSequence text, int start, int end, Paint.FontMetricsInt metrics) {
            if (metrics != null) {
                Paint.FontMetricsInt font = base.getFontMetricsInt();
                metrics.ascent = font.ascent - paddingVertical;
                metrics.descent = font.descent + paddingVertical;
                metrics.top = font.top - paddingVertical;
                metrics.bottom = font.bottom + paddingVertical;
            }
            return (int) Math.ceil(base.measureText(text, start, end)) + paddingHorizontal * 2;
        }

        @Override
        public void draw(Canvas canvas, CharSequence text, int start, int end, float x,
                         int top, int y, int bottom, Paint base) {
            float width = base.measureText(text, start, end);
            Paint.FontMetricsInt font = base.getFontMetricsInt();
            // y 是文字基线：以基线为基准上下各扩一段，底色自然包住文字且上下等距
            float rectTop = y + font.ascent - paddingVertical;
            float rectBottom = y + font.descent + paddingVertical;
            paint.setColor(background);
            canvas.drawRoundRect(
                new RectF(x, rectTop, x + width + paddingHorizontal * 2, rectBottom),
                radius, radius, paint);
            int previous = base.getColor();
            base.setColor(foreground);
            canvas.drawText(text, start, end, x + paddingHorizontal, y, base);
            base.setColor(previous);
        }
    }
}
