package kr.gagyebu.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/** 휴대폰 안에 가계부 데이터와 '자동 인식 대기' 목록을 저장합니다. */
public final class Store {
    private static final Object LOCK = new Object();
    private static final String DATA = "data.json";
    private static final String DATA_BAK = "data.bak.json";
    private static final String PENDING = "pending.json";
    private static final int MAX_PENDING = 500;

    private Store() {}

    static String readStream(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    static String readFile(File f) {
        if (!f.exists()) return "";
        try (FileInputStream in = new FileInputStream(f)) {
            return readStream(in);
        } catch (IOException e) {
            return "";
        }
    }

    static boolean writeFileAtomic(File f, String text) {
        File tmp = new File(f.getParentFile(), f.getName() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (IOException e) {
            return false;
        }
        return tmp.renameTo(f);
    }

    static void copyFile(File from, File to) {
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } catch (IOException ignored) {
        }
    }

    public static String loadData(Context c) {
        synchronized (LOCK) {
            return readFile(new File(c.getFilesDir(), DATA));
        }
    }

    public static String loadBackupData(Context c) {
        synchronized (LOCK) {
            return readFile(new File(c.getFilesDir(), DATA_BAK));
        }
    }

    public static boolean saveData(Context c, String json) {
        if (json == null || json.length() < 2) return false;
        synchronized (LOCK) {
            File f = new File(c.getFilesDir(), DATA);
            File bak = new File(c.getFilesDir(), DATA_BAK);
            // 직전 데이터 복사본을 10분에 한 번 남겨 둡니다 (파일이 깨졌을 때 대비)
            if (f.exists() && f.length() > 2 && (!bak.exists() || System.currentTimeMillis() - bak.lastModified() > 10 * 60 * 1000L)) {
                copyFile(f, bak);
            }
            return writeFileAtomic(f, json);
        }
    }

    private static JSONArray readPending(Context c) {
        String s = readFile(new File(c.getFilesDir(), PENDING));
        if (s.isEmpty()) return new JSONArray();
        try {
            return new JSONArray(s);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static String getPending(Context c) {
        synchronized (LOCK) {
            return readPending(c).toString();
        }
    }

    /** @return 새로 추가했으면 true, 이미 있던 것이면 false */
    public static boolean addPending(Context c, String source, String sender, String pkg, String body, long ts) {
        if (body == null || body.trim().isEmpty()) return false;
        synchronized (LOCK) {
            JSONArray arr = readPending(c);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                if (body.equals(o.optString("body")) && Math.abs(ts - o.optLong("ts")) < 3 * 60 * 1000L) return false;
            }
            try {
                JSONObject o = new JSONObject();
                o.put("id", ts + "-" + Integer.toHexString((body + sender + source).hashCode()));
                o.put("source", source);
                o.put("sender", sender == null ? "" : sender);
                o.put("pkg", pkg == null ? "" : pkg);
                o.put("body", body);
                o.put("ts", ts);
                arr.put(o);
            } catch (JSONException e) {
                return false;
            }
            JSONArray out = arr;
            if (arr.length() > MAX_PENDING) {
                out = new JSONArray();
                for (int i = arr.length() - MAX_PENDING; i < arr.length(); i++) out.put(arr.opt(i));
            }
            return writeFileAtomic(new File(c.getFilesDir(), PENDING), out.toString());
        }
    }

    public static void removePending(Context c, String idsJson) {
        synchronized (LOCK) {
            Set<String> ids = new HashSet<>();
            try {
                JSONArray a = new JSONArray(idsJson);
                for (int i = 0; i < a.length(); i++) ids.add(a.optString(i));
            } catch (JSONException e) {
                return;
            }
            JSONArray arr = readPending(c);
            JSONArray out = new JSONArray();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                if (!ids.contains(o.optString("id"))) out.put(o);
            }
            writeFileAtomic(new File(c.getFilesDir(), PENDING), out.toString());
        }
    }
}
