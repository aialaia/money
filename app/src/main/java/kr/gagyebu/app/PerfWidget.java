package kr.gagyebu.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.util.Calendar;
import java.util.Locale;

/**
 * 홈 화면 '카드 실적' 위젯.
 * 앱에서 저장할 때마다 카드별 달마다 쓴 금액을 넘겨받아 두고, 지금 달(1일~말일) 실적을 보여줍니다.
 */
public class PerfWidget extends AppWidgetProvider {
    private static final String PREFS = "widget";
    private static final String KEY = "perf";
    static final int ROWS = 5;

    private static final int[] ROW = {R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4};
    private static final int[] NAME = {R.id.name0, R.id.name1, R.id.name2, R.id.name3, R.id.name4};
    private static final int[] AMT = {R.id.amt0, R.id.amt1, R.id.amt2, R.id.amt3, R.id.amt4};
    private static final int[] STATUS = {R.id.status0, R.id.status1, R.id.status2, R.id.status3, R.id.status4};
    private static final int[] BAR = {R.id.pb0, R.id.pb1, R.id.pb2, R.id.pb3, R.id.pb4};
    private static final int[] BAR_OK = {R.id.pbok0, R.id.pbok1, R.id.pbok2, R.id.pbok3, R.id.pbok4};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews v = build(context);
        for (int id : ids) manager.updateAppWidget(id, v);
    }

    /** 앱에서 받은 실적 정보를 저장하고 위젯을 다시 그립니다. */
    static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json == null ? "" : json).apply();
        updateAll(c);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, PerfWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static boolean hasWidget(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return false;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, PerfWidget.class));
        return ids != null && ids.length > 0;
    }

    private static RemoteViews build(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_perf);
        Calendar now = Calendar.getInstance();
        int y = now.get(Calendar.YEAR), m = now.get(Calendar.MONTH) + 1;
        String key = String.format(Locale.US, "%04d-%02d", y, m);
        v.setTextViewText(R.id.period, m + "월");

        Intent open = new Intent(c, MainActivity.class);
        open.putExtra("tab", "assets");
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.root, pi);

        JSONArray cards = new JSONArray();
        try {
            String s = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "");
            if (s != null && !s.isEmpty()) {
                JSONArray a = new JSONObject(s).optJSONArray("cards");
                if (a != null) cards = a;
            }
        } catch (Exception ignored) {
        }

        int shown = Math.min(ROWS, cards.length());
        v.setViewVisibility(R.id.empty, shown == 0 ? View.VISIBLE : View.GONE);
        for (int i = 0; i < ROWS; i++) {
            if (i >= shown) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            JSONObject card = cards.optJSONObject(i);
            if (card == null) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            long target = card.optLong("target", 0);
            JSONObject usedMap = card.optJSONObject("used");
            long used = usedMap == null ? 0 : usedMap.optLong(key, 0);
            boolean ok = target > 0 && used >= target;
            int pct = target > 0 ? (int) Math.max(0, Math.min(100, used * 100 / target)) : 0;

            v.setViewVisibility(ROW[i], View.VISIBLE);
            v.setTextViewText(NAME[i], card.optString("name", "카드"));
            v.setTextViewText(AMT[i], shortWon(used) + " / " + shortWon(target));
            if (ok) {
                v.setTextViewText(STATUS[i], "달성 ✓");
                v.setTextColor(STATUS[i], 0xFF33A174);
            } else {
                v.setTextViewText(STATUS[i], shortWon(target - used) + " 남음");
                v.setTextColor(STATUS[i], 0xFFE46A6A);
            }
            v.setViewVisibility(BAR[i], ok ? View.GONE : View.VISIBLE);
            v.setViewVisibility(BAR_OK[i], ok ? View.VISIBLE : View.GONE);
            v.setProgressBar(ok ? BAR_OK[i] : BAR[i], 100, pct, false);
        }
        int more = cards.length() - shown;
        v.setViewVisibility(R.id.more, more > 0 ? View.VISIBLE : View.GONE);
        if (more > 0) v.setTextViewText(R.id.more, "외 " + more + "장 · 위젯을 늘리면 더 보여요");
        return v;
    }

    /** 123,000 → 12.3만, 300,000 → 30만, 9,500 → 9,500 */
    static String shortWon(long n) {
        long a = Math.abs(n);
        String sign = n < 0 ? "-" : "";
        if (a >= 100000000L) {
            return sign + trim(a / 100000000.0) + "억";
        }
        if (a >= 10000L) {
            return sign + trim(a / 10000.0) + "만";
        }
        return sign + NumberFormat.getInstance(Locale.KOREA).format(a);
    }

    private static String trim(double d) {
        double r = Math.floor(d * 10) / 10.0;
        if (r == Math.floor(r)) return NumberFormat.getInstance(Locale.KOREA).format((long) r);
        return String.format(Locale.US, "%.1f", r);
    }
}
