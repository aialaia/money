package kr.gagyebu.app;

import android.app.Notification;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.Iterator;
import java.util.LinkedHashMap;

/**
 * 은행·카드·증권 앱, 카카오톡 금융 채널(알림톡), 장문 문자(LMS) 알림을 읽어
 * 입출금·결제 내용만 '자동 인식 대기' 목록에 담습니다. (FinFilter 참고)
 */
public class NotiListener extends NotificationListenerService {
    private static final LinkedHashMap<String, Long> RECENT = new LinkedHashMap<>();

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null) return;
            String pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(getPackageName())) return;
            if (sbn.isOngoing()) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle ex = n.extras;
            if (ex == null) return;

            String title = str(ex.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(ex.getCharSequence(Notification.EXTRA_TEXT));
            String big = str(ex.getCharSequence(Notification.EXTRA_BIG_TEXT));
            String msg = lastMessage(ex);
            String body = !big.isEmpty() ? big : (!msg.isEmpty() ? msg : text);
            if (body.isEmpty()) return;
            String full = title.isEmpty() ? body : title + "\n" + body;
            boolean group = ex.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION, false)
                    || ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE) != null;
            String label = appLabel(pkg);
            // 은행·카드·증권 앱과 카카오톡 금융 채널, 금융기관 문자만 담아요 (친구 대화·단톡방은 빼요)
            if (!FinFilter.acceptNotification(pkg, label, title, body, group)) return;

            String key = pkg + "|" + body;
            long now = System.currentTimeMillis();
            synchronized (RECENT) {
                Long last = RECENT.get(key);
                if (last != null && now - last < 10 * 60 * 1000L) return;
                RECENT.put(key, now);
                if (RECENT.size() > 200) {
                    Iterator<String> it = RECENT.keySet().iterator();
                    it.next();
                    it.remove();
                }
            }
            if (Store.addPending(this, "noti", FinFilter.KAKAO.equals(pkg) && !title.isEmpty() ? title : label, pkg, full, sbn.getPostTime())) {
                MainActivity.notifyNewPending();
            }
        } catch (Throwable ignored) {
        }
    }

    private static String str(CharSequence cs) {
        return cs == null ? "" : cs.toString().trim();
    }

    @SuppressWarnings("deprecation")
    private static String lastMessage(Bundle ex) {
        Parcelable[] arr = ex.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (arr == null || arr.length == 0) return "";
        Parcelable p = arr[arr.length - 1];
        if (p instanceof Bundle) {
            CharSequence cs = ((Bundle) p).getCharSequence("text");
            return cs == null ? "" : cs.toString().trim();
        }
        return "";
    }

    private String appLabel(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            CharSequence l = pm.getApplicationLabel(ai);
            return l == null ? pkg : l.toString();
        } catch (Exception e) {
            return pkg;
        }
    }
}
