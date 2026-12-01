package com.localdatatool.toolbox.capture;

import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * 前台服务自持解码页 → 现有悬浮窗控制器的发布通道（2026-12-02）。
 *
 * <p>悬浮窗（{@link BattleOverlayController} / 附近面板）一直归 Activity 持有 —— 它要 Activity
 * 的 Context 画窗口。服务里的 1x1 解码页只负责解码，画仍走同一个控制器：</p>
 * <ul>
 *   <li>{@link #bind} / {@link #unbind} 由 MainActivity 在 onDestroy 前后维护；</li>
 *   <li>宿主已销毁（比如用户在后台把 App 划掉）时所有发布会安全地变成 no-op，不崩；</li>
 *   <li>控制器的方法必须在主线程执行（WindowManager / View），非主线程自动切过去。</li>
 * </ul>
 *
 * <p>采集停止时用 {@link #hide()} 主动收起：后台页面可能来不及推 {@code visible:false}，
 * 不收起会让悬浮窗停在最后一帧（AC-4）。</p>
 */
public final class OverlayBus {

    private static final String TAG = "RocoPerf";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static volatile WeakReference<BattleOverlayController> bound = new WeakReference<>(null);
    /**
     * 最近一次真正画到面板上的附近数据时间（payload.updatedAt）。
     *
     * <p>主页面从「被冻结 10 分钟」恢复时，原生 `__rocoOverlayTick` 会先把它的最后一帧
     * 强推一次；如果那一帧比宿主刚推的旧，面板会肉眼可见地倒退（AC-3 不允许）。
     * 这里记住已显示的最新时间，比它旧 2 秒以上的推送直接丢弃，等主页面解到新数据再接管。
     * 2 秒余量用于容忍两次取时间的先后抖动。</p>
     */
    private static volatile long lastNearbyUpdatedAt;

    private OverlayBus() {}

    public static void bind(BattleOverlayController controller) {
        bound = new WeakReference<>(controller);
    }

    public static void unbind(BattleOverlayController controller) {
        if (bound.get() == controller) bound = new WeakReference<>(null);
    }

    /** 当前有没有可用的悬浮窗控制器（Activity 还活着）。 */
    static boolean isBound() {
        return bound.get() != null;
    }

    /** 附近面板 + 命中区数据（网页 updateNearbyOverlay），返回给网页的状态串。 */
    static String publishNearby(JSONObject payload) {
        long stamp = payload == null ? 0 : payload.optLong("updatedAt", 0);
        if (stamp > 0) lastNearbyUpdatedAt = Math.max(lastNearbyUpdatedAt, stamp);
        return publish(payload, false);
    }

    /**
     * 这帧附近数据是否比已经显示的那一帧更旧（主页面解冻后的「最后一帧」）。
     * 只在有宿主推过数据之后才会命中；正常前台推送不受影响。
     */
    public static boolean isStaleNearby(JSONObject payload) {
        long stamp = payload == null ? 0 : payload.optLong("updatedAt", 0);
        long shown = lastNearbyUpdatedAt;
        return stamp > 0 && shown > 0 && stamp + 2000 < shown;
    }

    /** 战斗球状态（网页 updateBattleOverlay）。 */
    static String publishBattle(JSONObject payload) {
        return publish(payload, true);
    }

    private static String publish(JSONObject payload, boolean battle) {
        BattleOverlayController target = bound.get();
        if (target == null) return "unsupported";
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return battle ? target.update(payload) : target.updateNearby(payload);
        }
        MAIN.post(() -> {
            BattleOverlayController later = bound.get();
            if (later == null) return;
            if (battle) later.update(payload);
            else later.updateNearby(payload);
        });
        return "ok";
    }

    /** 采集停止 / 服务销毁：收起球、命中卡与附近面板（不依赖后台页面能否推消息）。 */
    static void hide() {
        Runnable task = () -> {
            BattleOverlayController target = bound.get();
            if (target == null) return;
            target.updateNearby(null);
            target.update(null);
            Log.i(TAG, "nativeDecoder 采集结束，已收起悬浮窗");
        };
        if (Looper.myLooper() == Looper.getMainLooper()) task.run();
        else MAIN.post(task);
    }
}
