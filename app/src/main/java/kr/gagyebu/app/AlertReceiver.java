package kr.gagyebu.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 잔액 부족 알림.
 * 앱이 계산한 '언제, 무슨 말' 목록을 받아 그 시각에 휴대폰 알림을 띄워요.
 * 휴대폰을 다시 켜거나 앱을 업데이트하면 남은 알림을 다시 맞춰 둬요.
 */
public class AlertReceiver extends BroadcastReceiver {
    static final String ACTION = "kr.gagyebu.app.ALERT";
    static final String CHANNEL = "balance";
    private static final String PREFS = "alerts";
    private static final int CODE_BASE = 7000;
    private static final int MAX = 20;

    @Override
    public void onReceive(Context c, Intent intent) {
        String act = intent == null ? null : intent.getAction();
        if (ACTION.equals(act)) {
            show(c, intent.getIntExtra("id", 0), intent.getStringExtra("title"), intent.getStringExtra("text"));
            return;
        }
        if (Intent.ACTION_BOOT_COMPLETED.equals(act) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(act)) {
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            schedule(c, p.getString("list", "[]"));
        }
    }

    private static PendingIntent pi(Context c, int id, String title, String text, int flags) {
        Intent i = new Intent(c, AlertReceiver.class).setAction(ACTION);
        if (title != null) {
            i.putExtra("id", id);
            i.putExtra("title", title);
            i.putExtra("text", text);
        }
        return PendingIntent.getBroadcast(c, CODE_BASE + id, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /** json: [{id, at(ms), title, text}] — 예전 알림은 모두 지우고 새로 맞춰요 */
    static void schedule(Context c, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int id = 1; id <= MAX; id++) {
            PendingIntent old = pi(c, id, null, null, PendingIntent.FLAG_NO_CREATE);
            if (old != null) {
                am.cancel(old);
                old.cancel();
            }
        }
        JSONArray keep = new JSONArray();
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(json == null ? "[]" : json);
            for (int k = 0; k < arr.length() && k < MAX; k++) {
                JSONObject o = arr.optJSONObject(k);
                if (o == null) continue;
                int id = o.optInt("id", k + 1);
                long at = o.optLong("at", 0);
                if (id < 1 || id > MAX || at <= now) continue;
                PendingIntent p = pi(c, id, o.optString("title"), o.optString("text"), PendingIntent.FLAG_UPDATE_CURRENT);
                // 정확한 시각 권한 없이 쓰는 방식이라 몇 분 늦을 수 있어요
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
                keep.put(o);
            }
        } catch (Exception ignored) {
        }
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("list", keep.toString()).apply();
    }

    static void ensureChannel(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "잔액 부족 알림", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("관리비·이자·카드값이 빠질 때 통장 잔액이 모자랄 것 같으면 알려 줘요");
        nm.createNotificationChannel(ch);
    }

    private static void show(Context c, int id, String title, String text) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || !nm.areNotificationsEnabled()) return;
            ensureChannel(c);
            Intent open = new Intent(c, MainActivity.class)
                    .putExtra("tab", "forecast")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent tap = PendingIntent.getActivity(c, 7100 + id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification n = new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat)
                    .setContentTitle(title == null ? "잔액을 확인해 주세요" : title)
                    .setContentText(text == null ? "" : text)
                    .setStyle(new Notification.BigTextStyle().bigText(text == null ? "" : text))
                    .setContentIntent(tap)
                    .setAutoCancel(true)
                    .build();
            nm.notify(7200 + id, n);
        } catch (Exception ignored) {
        }
    }
}
