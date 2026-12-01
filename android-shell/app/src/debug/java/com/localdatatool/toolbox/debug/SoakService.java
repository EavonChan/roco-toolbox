package com.localdatatool.toolbox.debug;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

import com.localdatatool.toolbox.R;

/**
 * 浸泡回放的保活服务（debug 专用，2026-12-02）。
 *
 * <p>按 HOME 之后进程需要继续跑 10 分钟（这正是要验证的「不被杀后台」），所以用前台服务 +
 * PARTIAL_WAKE_LOCK 保活。不做任何采集 / VPN，只负责让宿主有机会被系统当成前台进程。</p>
 */
public final class SoakService extends Service {

    static final String START = "com.localdatatool.toolbox.debug.SOAK_START";
    private static final String CHANNEL = "roco-soak";
    private static final int NOTICE = 7361;

    private PowerManager.WakeLock wakeLock;

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, "悬浮窗浸泡回放（debug）", NotificationManager.IMPORTANCE_LOW);
            manager.createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notice = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_capture)
            .setContentTitle("悬浮窗浸泡回放（debug）")
            .setContentText("正在后台解码，10 分钟后由脚本结束")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTICE, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTICE, notice);
        }
        if (wakeLock == null) {
            PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
            if (power != null) {
                wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "roco:overlay-soak");
                // 1 小时上限只是为了不泄漏；脚本 10 分钟就 stop 了
                wakeLock.acquire(60L * 60L * 1000L);
            }
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        SoakRuntime.stop();
        if (wakeLock != null) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
                // 没拿到 / 已经释放
            }
            wakeLock = null;
        }
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }
}
