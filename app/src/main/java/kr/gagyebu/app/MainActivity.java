package kr.gagyebu.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.provider.Telephony;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

public class MainActivity extends Activity {
    private static final int REQ_SAVE = 11;
    private static final int REQ_OPEN = 12;
    private static final int REQ_TREE = 13;
    private static final int REQ_SAVE_ZIP = 14;
    private static final int REQ_OPEN_DATA = 15;
    private static final int REQ_OCR = 16;
    private static final int REQ_SMS = 21;
    private static final int REQ_NOTI = 22;
    private static final long MAX_IMPORT = 40L * 1024 * 1024;
    private static final String PREFS = "app";
    private static final String KEY_TREE = "backupTree";

    private static WeakReference<MainActivity> current = new WeakReference<>(null);
    /** 글자 인식·인터넷처럼 오래 걸리는 일은 여기서 따로 해요 */
    private static final ExecutorService BG = Executors.newFixedThreadPool(2);
    /** 크기가 큰 결과(엑셀 파일 내용, 글자 인식 결과)는 여기에 두고 화면에서 가져가요 */
    private static final Map<String, String> RESULTS = new HashMap<>();

    private WebView web;
    private String pendingSaveText;
    private String pendingZipParts;
    private String launchTab;

    /** 문자·알림이 새로 들어오면 열려 있는 화면에 알려 줍니다. */
    static void notifyNewPending() {
        emitCurrent("pending", "{}");
    }

    static void emitCurrent(final String event, final String payload) {
        final MainActivity a = current.get();
        if (a == null || a.isFinishing()) return;
        a.runOnUiThread(() -> a.emit(event, payload));
    }

    static void putResult(String key, String value) {
        synchronized (RESULTS) {
            RESULTS.put(key, value);
        }
    }

    static String takeResultNow(String key) {
        synchronized (RESULTS) {
            String v = RESULTS.remove(key);
            return v == null ? "" : v;
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = new WeakReference<>(this);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("file:///android_asset/www/index.html");
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
        emit("launch", "{}");
    }

    /** 위젯을 눌러서 열었거나, 다른 앱에서 사진을 '공유'해서 열었을 때 */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String tab = intent.getStringExtra("tab");
        if (tab != null && !tab.isEmpty()) launchTab = tab;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String type = intent.getType();
            Uri uri = sharedUri(intent);
            if (uri != null && type != null && type.startsWith("image/")) startOcr(uri, "share");
            // 같은 사진을 두 번 읽지 않게 지워 둬요
            intent.setAction(Intent.ACTION_MAIN);
        }
    }

    @SuppressWarnings("deprecation")
    private static Uri sharedUri(Intent intent) {
        if (Build.VERSION.SDK_INT >= 33) return intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        Object o = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return o instanceof Uri ? (Uri) o : null;
    }

    private void startOcr(final Uri uri, final String src) {
        Toast.makeText(this, "사진에서 글자를 읽고 있어요…", Toast.LENGTH_SHORT).show();
        final android.content.Context app = getApplicationContext();
        BG.execute(() -> {
            String r = OcrHelper.recognize(app, uri);
            putResult("ocr", r);
            emitCurrent("ocr", "{\"src\":\"" + src + "\"}");
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        current = new WeakReference<>(this);
        emit("resume", "{}");
    }

    @Override
    protected void onPause() {
        emit("pause", "{}");
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript("(window.onBack && window.onBack()) ? '1' : '0'", value -> {
            if (!"\"1\"".equals(value)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (current.get() == this) current = new WeakReference<>(null);
        if (web != null) {
            web.removeJavascriptInterface("Android");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    void emit(String event, String payload) {
        if (web == null) return;
        String js = "window.__native && window.__native(" + JSONObject.quote(event) + "," + JSONObject.quote(payload == null ? "" : payload) + ")";
        web.evaluateJavascript(js, null);
    }

    void emitOnUi(final String event, final String payload) {
        runOnUiThread(() -> emit(event, payload));
    }

    static String result(boolean ok, String msg) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", ok);
            o.put("msg", msg == null ? "" : msg);
        } catch (JSONException ignored) {
        }
        return o.toString();
    }

    private boolean notifAllowed() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(this).areNotificationsEnabled();
    }

    private boolean hasSms() {
        return checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_SMS) {
            emit("smsPermission", "{\"granted\":" + hasSms() + "}");
        } else if (requestCode == REQ_NOTI) {
            emit("notifPerm", "{\"granted\":" + notifAllowed() + "}");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
        if (requestCode == REQ_SAVE) {
            String text = pendingSaveText;
            pendingSaveText = null;
            if (uri == null || text == null) {
                emit("saveFile", result(false, "저장을 취소했어요"));
                return;
            }
            try (OutputStream os = openOut(getContentResolver(), uri)) {
                os.write(text.getBytes(StandardCharsets.UTF_8));
                emit("saveFile", result(true, ""));
            } catch (Exception e) {
                emit("saveFile", result(false, "저장하지 못했어요: " + e.getMessage()));
            }
        } else if (requestCode == REQ_OPEN) {
            if (uri == null) {
                emit("openFile", result(false, ""));
                return;
            }
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IllegalStateException("파일을 열 수 없어요");
                String text = Store.readStream(in);
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("text", text);
                emit("openFile", o.toString());
            } catch (Exception e) {
                emit("openFile", result(false, "파일을 읽지 못했어요: " + e.getMessage()));
            }
        } else if (requestCode == REQ_SAVE_ZIP) {
            String parts = pendingZipParts;
            pendingZipParts = null;
            if (uri == null || parts == null) {
                emit("saveFile", result(false, "저장을 취소했어요"));
                return;
            }
            try (OutputStream os = openOut(getContentResolver(), uri)) {
                writeZip(os, parts);
                emit("saveFile", result(true, ""));
            } catch (Exception e) {
                emit("saveFile", result(false, "저장하지 못했어요: " + e.getMessage()));
            }
        } else if (requestCode == REQ_OPEN_DATA) {
            if (uri == null) {
                emit("openData", result(false, ""));
                return;
            }
            final Uri u = uri;
            final android.content.Context app = getApplicationContext();
            BG.execute(() -> {
                String r = readDataFile(app, u);
                putResult("data", r);
                emitCurrent("openData", "{\"ok\":true,\"ready\":true}");
            });
        } else if (requestCode == REQ_OCR) {
            if (uri == null) {
                emit("ocr", "{\"src\":\"pick\",\"cancel\":true}");
                return;
            }
            startOcr(uri, "pick");
        } else if (requestCode == REQ_TREE) {
            if (uri == null) {
                emit("backupFolder", result(false, ""));
                return;
            }
            try {
                getContentResolver().takePersistableUriPermission(uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_TREE, uri.toString()).apply();
                emit("backupFolder", result(true, folderName(uri)));
            } catch (Exception e) {
                emit("backupFolder", result(false, "이 폴더는 쓸 수 없어요. 휴대폰 내장 저장공간의 폴더를 골라 주세요"));
            }
        }
    }

    private static OutputStream openOut(ContentResolver cr, Uri uri) throws Exception {
        OutputStream os;
        try {
            os = cr.openOutputStream(uri, "wt");
        } catch (Exception e) {
            os = cr.openOutputStream(uri, "w");
        }
        if (os == null) throw new IllegalStateException("파일을 열 수 없어요");
        return os;
    }

    /** partsJson: [["경로", "내용"], ...] 순서대로 zip(엑셀 .xlsx) 파일을 만듭니다. */
    static void writeZip(OutputStream os, String partsJson) throws Exception {
        JSONArray arr = new JSONArray(partsJson);
        ZipOutputStream z = new ZipOutputStream(os);
        z.setLevel(6);
        for (int i = 0; i < arr.length(); i++) {
            JSONArray p = arr.getJSONArray(i);
            z.putNextEntry(new ZipEntry(p.getString(0)));
            z.write(p.getString(1).getBytes(StandardCharsets.UTF_8));
            z.closeEntry();
        }
        z.finish();
        z.flush();
    }

    private static String displayName(android.content.Context c, Uri uri) {
        try (Cursor cur = c.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) {
                String n = cur.getString(0);
                if (n != null) return n;
            }
        } catch (Exception ignored) {
        }
        String p = uri.getLastPathSegment();
        return p == null ? "" : p;
    }

    /** 엑셀(.xlsx)이면 안의 XML들을, CSV 같은 글자 파일이면 글자를 돌려줍니다. */
    static String readDataFile(android.content.Context c, Uri uri) {
        try {
            byte[] data;
            try (InputStream in = c.getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IllegalStateException("파일을 열 수 없어요");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_IMPORT) throw new IllegalStateException("파일이 너무 커요 (40MB까지)");
                }
                data = out.toByteArray();
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("name", displayName(c, uri));
            if (data.length >= 4 && data[0] == 'P' && data[1] == 'K') {
                JSONObject parts = new JSONObject();
                long total = 0;
                try (ZipInputStream zin = new ZipInputStream(new ByteArrayInputStream(data))) {
                    ZipEntry e;
                    byte[] buf = new byte[16384];
                    while ((e = zin.getNextEntry()) != null) {
                        String name = e.getName();
                        if (e.isDirectory() || !(name.endsWith(".xml") || name.endsWith(".rels"))) continue;
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        int n;
                        while ((n = zin.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            total += n;
                            if (total > MAX_IMPORT * 3) throw new IllegalStateException("엑셀 내용이 너무 커요");
                        }
                        parts.put(name, new String(out.toByteArray(), StandardCharsets.UTF_8));
                    }
                }
                o.put("kind", "zip");
                o.put("parts", parts);
            } else if (data.length >= 8 && (data[0] & 0xFF) == 0xD0 && (data[1] & 0xFF) == 0xCF) {
                return result(false, "예전 엑셀(.xls) 파일은 열 수 없어요. 엑셀에서 '다른 이름으로 저장 → .xlsx'로 바꿔 주세요");
            } else {
                o.put("kind", "text");
                o.put("text", decodeText(data));
            }
            return o.toString();
        } catch (Throwable e) {
            return result(false, "파일을 읽지 못했어요: " + e.getMessage());
        }
    }

    /** UTF-8이 아니면 한글 윈도우 엑셀이 쓰는 CP949(EUC-KR)로 읽어요 */
    private static String decodeText(byte[] data) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(data)).toString();
        } catch (CharacterCodingException e) {
            for (String cs : new String[]{"MS949", "x-windows-949", "windows-949", "EUC-KR"}) {
                try {
                    if (Charset.isSupported(cs)) return new String(data, Charset.forName(cs));
                } catch (Exception ignored) {
                }
            }
            return new String(data, StandardCharsets.UTF_8);
        }
    }

    private static String folderName(Uri tree) {
        try {
            String id = DocumentsContract.getTreeDocumentId(tree);
            int i = id.indexOf(':');
            String path = i >= 0 ? id.substring(i + 1) : id;
            return path.isEmpty() ? "내장 저장공간" : path;
        } catch (Exception e) {
            return "선택한 폴더";
        }
    }

    private int importSms(long since) {
        int added = 0;
        String[] proj = {"address", "body", "date"};
        try (Cursor c = getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI, proj,
                "date > ?", new String[]{String.valueOf(since)}, "date ASC")) {
            if (c != null) {
                while (c.moveToNext()) {
                    String addr = c.getString(0);
                    String body = c.getString(1);
                    long date = c.getLong(2);
                    if (body != null && FinFilter.acceptSms(addr, body)
                            && Store.addPending(this, "sms", addr == null ? "" : addr, "", body, date)) {
                        added++;
                    }
                }
            }
        }
        return added;
    }

    /** 장문 문자(LMS/MMS)는 따로 저장되어 있어서 따로 읽습니다. */
    private int importMms(long since) {
        int added = 0;
        ContentResolver cr = getContentResolver();
        try (Cursor c = cr.query(Uri.parse("content://mms/inbox"), new String[]{"_id", "date"},
                "date > ?", new String[]{String.valueOf(since / 1000L)}, "date ASC")) {
            if (c == null) return 0;
            while (c.moveToNext()) {
                String id = c.getString(0);
                long date = c.getLong(1) * 1000L;
                String body = mmsText(cr, id);
                String from = mmsFrom(cr, id);
                if (!body.isEmpty() && FinFilter.acceptSms(from, body)
                        && Store.addPending(this, "sms", from, "", body, date)) {
                    added++;
                }
            }
        }
        return added;
    }

    /** 장문 문자를 보낸 번호 (type 137 = 보낸 사람) */
    private static String mmsFrom(ContentResolver cr, String mmsId) {
        try (Cursor a = cr.query(Uri.parse("content://mms/" + mmsId + "/addr"), new String[]{"address"}, "type=137", null, null)) {
            if (a != null && a.moveToFirst()) {
                String v = a.getString(0);
                return v == null || v.contains("insert-address-token") ? "" : v;
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private static String mmsText(ContentResolver cr, String mmsId) {
        StringBuilder sb = new StringBuilder();
        try (Cursor p = cr.query(Uri.parse("content://mms/part"), new String[]{"_id", "ct", "_data", "text"},
                "mid=?", new String[]{mmsId}, null)) {
            if (p == null) return "";
            while (p.moveToNext()) {
                String ct = p.getString(1);
                if (!"text/plain".equals(ct)) continue;
                String partId = p.getString(0);
                String dataPath = p.getString(2);
                String t;
                if (dataPath != null) {
                    try (InputStream in = cr.openInputStream(Uri.parse("content://mms/part/" + partId))) {
                        t = in == null ? "" : Store.readStream(in);
                    } catch (Exception e) {
                        t = "";
                    }
                } else {
                    t = p.getString(3);
                }
                if (t != null) sb.append(t);
            }
        } catch (Exception ignored) {
        }
        return sb.toString();
    }

    private String autoBackupNow(String text, String name) {
        String t = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_TREE, null);
        if (t == null) return "폴더 없음";
        ContentResolver cr = getContentResolver();
        Uri tree = Uri.parse(t);
        String treeDocId = DocumentsContract.getTreeDocumentId(tree);
        Uri dirDoc = DocumentsContract.buildDocumentUriUsingTree(tree, treeDocId);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, treeDocId);
        Uri target = null;
        List<String[]> autos = new ArrayList<>();
        try (Cursor c = cr.query(children, new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            while (c != null && c.moveToNext()) {
                String id = c.getString(0);
                String nm = c.getString(1);
                if (nm == null) continue;
                if (nm.equals(name)) target = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                else if (nm.startsWith("gagyebu-auto-")) autos.add(new String[]{nm, id});
            }
        } catch (Exception e) {
            return "폴더를 읽을 수 없어요. 폴더를 다시 골라 주세요";
        }
        try {
            if (target == null) target = DocumentsContract.createDocument(cr, dirDoc, "application/json", name);
            if (target == null) return "파일을 만들 수 없어요";
            try (OutputStream os = openOut(cr, target)) {
                os.write(text.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            return "저장하지 못했어요: " + e.getMessage();
        }
        // 자동 백업은 최근 30개만 남깁니다
        Collections.sort(autos, (a, b) -> b[0].compareTo(a[0]));
        for (int i = 29; i < autos.size(); i++) {
            try {
                DocumentsContract.deleteDocument(cr, DocumentsContract.buildDocumentUriUsingTree(tree, autos.get(i)[1]));
            } catch (Exception ignored) {
            }
        }
        return "ok";
    }

    /** 화면(JavaScript)에서 부르는 기능들 */
    public class Bridge {
        @JavascriptInterface
        public String loadData() {
            return Store.loadData(MainActivity.this);
        }

        @JavascriptInterface
        public String loadBackupData() {
            return Store.loadBackupData(MainActivity.this);
        }

        @JavascriptInterface
        public boolean saveData(String json) {
            return Store.saveData(MainActivity.this, json);
        }

        @JavascriptInterface
        public String getPending() {
            return Store.getPending(MainActivity.this);
        }

        @JavascriptInterface
        public void removePending(String idsJson) {
            Store.removePending(MainActivity.this, idsJson);
        }

        @JavascriptInterface
        public boolean hasSmsPermission() {
            return hasSms();
        }

        @JavascriptInterface
        public void requestSmsPermission() {
            runOnUiThread(() -> requestPermissions(
                    new String[]{Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS}, REQ_SMS));
        }

        @JavascriptInterface
        public boolean isNotiAccessEnabled() {
            return NotificationManagerCompat.getEnabledListenerPackages(MainActivity.this).contains(getPackageName());
        }

        @JavascriptInterface
        public void openNotiAccessSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "설정 화면을 열 수 없어요", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void openAppDetails() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName())));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "앱 정보 화면을 열 수 없어요", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String readRecentSms(int days) {
            JSONObject o = new JSONObject();
            try {
                if (!hasSms()) {
                    o.put("error", "문자 읽기 권한이 없어요");
                    return o.toString();
                }
                long since = System.currentTimeMillis() - Math.max(1, days) * 86400000L;
                int added = 0;
                String err = "";
                try {
                    added += importSms(since);
                } catch (Exception e) {
                    err = "문자를 읽지 못했어요: " + e.getMessage();
                }
                try {
                    added += importMms(since);
                } catch (Exception ignored) {
                }
                o.put("added", added);
                if (!err.isEmpty()) o.put("error", err);
            } catch (JSONException ignored) {
            }
            return o.toString();
        }

        @JavascriptInterface
        public void saveFile(String text, String name, String mime) {
            pendingSaveText = text;
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                i.putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(i, REQ_SAVE);
                } catch (ActivityNotFoundException e) {
                    pendingSaveText = null;
                    emit("saveFile", result(false, "파일 저장 화면을 열 수 없어요"));
                }
            });
        }

        @JavascriptInterface
        public void shareFile(String text, String name, String mime, String subject) {
            try {
                File dir = new File(getCacheDir(), "share");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("임시 폴더를 만들 수 없어요");
                File f = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }
                final Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                runOnUiThread(() -> {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.putExtra(Intent.EXTRA_SUBJECT, subject);
                    i.putExtra(Intent.EXTRA_TEXT, "가계부 백업 파일이에요. 복원할 때 이 파일을 고르세요.");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try {
                        startActivity(Intent.createChooser(i, "백업 파일 보내기"));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, "보낼 수 있는 앱이 없어요", Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Exception e) {
                emitOnUi("shareFile", result(false, e.getMessage()));
            }
        }

        @JavascriptInterface
        public void openFile() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(i, REQ_OPEN);
                } catch (ActivityNotFoundException e) {
                    emit("openFile", result(false, "파일 고르기 화면을 열 수 없어요"));
                }
            });
        }

        @JavascriptInterface
        public void chooseBackupFolder() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try {
                    startActivityForResult(i, REQ_TREE);
                } catch (ActivityNotFoundException e) {
                    emit("backupFolder", result(false, "폴더 고르기 화면을 열 수 없어요"));
                }
            });
        }

        @JavascriptInterface
        public String getBackupFolderName() {
            String t = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_TREE, null);
            return t == null ? "" : folderName(Uri.parse(t));
        }

        @JavascriptInterface
        public String autoBackup(String text, String name) {
            try {
                return autoBackupNow(text, name);
            } catch (Exception e) {
                return "오류: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public void toast(String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        /** 엑셀(.xlsx) 파일 저장: partsJson 은 [["경로","내용"], ...] */
        @JavascriptInterface
        public void saveZip(String partsJson, String name, String mime) {
            pendingZipParts = partsJson;
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                i.putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(i, REQ_SAVE_ZIP);
                } catch (ActivityNotFoundException e) {
                    pendingZipParts = null;
                    emit("saveFile", result(false, "파일 저장 화면을 열 수 없어요"));
                }
            });
        }

        /** 엑셀(.xlsx)·CSV 가져오기용 파일 고르기. 다 읽으면 'openData' 를 보내고 takeResult("data") 로 가져가요 */
        @JavascriptInterface
        public void openDataFile() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "application/vnd.ms-excel", "text/csv", "text/comma-separated-values",
                        "text/plain", "application/octet-stream", "application/zip"});
                try {
                    startActivityForResult(i, REQ_OPEN_DATA);
                } catch (ActivityNotFoundException e) {
                    emit("openData", result(false, "파일 고르기 화면을 열 수 없어요"));
                }
            });
        }

        @JavascriptInterface
        public String takeResult(String key) {
            return takeResultNow(key);
        }

        /** 캡쳐 사진 고르기 → 글자 읽기. 다 읽으면 'ocr' 을 보내고 takeResult("ocr") 로 가져가요 */
        @JavascriptInterface
        public void pickOcrImage() {
            runOnUiThread(() -> {
                Intent i;
                if (Build.VERSION.SDK_INT >= 33) {
                    i = new Intent(MediaStore.ACTION_PICK_IMAGES);
                    i.setType("image/*");
                } else {
                    i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("image/*");
                }
                try {
                    startActivityForResult(i, REQ_OCR);
                } catch (ActivityNotFoundException e) {
                    Intent j = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    j.addCategory(Intent.CATEGORY_OPENABLE);
                    j.setType("image/*");
                    try {
                        startActivityForResult(j, REQ_OCR);
                    } catch (ActivityNotFoundException e2) {
                        emit("ocr", "{\"src\":\"pick\",\"cancel\":true}");
                        Toast.makeText(MainActivity.this, "사진 고르기 화면을 열 수 없어요", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        /** 주식 현재가·환율 가져오기 (정해 둔 주소만). 결과는 'http' 이벤트로 {id, ok, status, body} */
        @JavascriptInterface
        public void httpGet(final String id, final String url) {
            BG.execute(() -> {
                JSONObject o = new JSONObject();
                try {
                    o.put("id", id);
                    try {
                        Net.Res r = Net.get(url);
                        o.put("ok", r.status >= 200 && r.status < 300);
                        o.put("status", r.status);
                        o.put("body", r.body);
                    } catch (Exception e) {
                        o.put("ok", false);
                        o.put("status", 0);
                        o.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
                    }
                } catch (JSONException ignored) {
                }
                emitCurrent("http", o.toString());
            });
        }

        /** 카드 실적 위젯에 보여줄 정보 */
        @JavascriptInterface
        public void updateWidget(String json) {
            PerfWidget.save(MainActivity.this, json);
        }

        @JavascriptInterface
        public boolean hasWidget() {
            return PerfWidget.hasWidget(MainActivity.this);
        }

        /** 홈 화면에 위젯을 바로 추가해 달라고 휴대폰에 요청해요 (런처가 지원할 때만) */
        @JavascriptInterface
        public boolean requestPinWidget() {
            try {
                AppWidgetManager m = getSystemService(AppWidgetManager.class);
                if (m == null || !m.isRequestPinAppWidgetSupported()) return false;
                return m.requestPinAppWidget(new ComponentName(MainActivity.this, PerfWidget.class), null, null);
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String takeLaunchTab() {
            String t = launchTab;
            launchTab = null;
            return t == null ? "" : t;
        }

        /** 잔액 부족 알림 일정: [{id, at, title, text}] */
        @JavascriptInterface
        public void setAlerts(String json) {
            AlertReceiver.schedule(getApplicationContext(), json);
        }

        /** 휴대폰 알림을 띄울 수 있는지: granted / denied */
        @JavascriptInterface
        public String notifPermission() {
            return notifAllowed() ? "granted" : "denied";
        }

        @JavascriptInterface
        public void requestNotifPermission() {
            runOnUiThread(() -> {
                if (notifAllowed()) {
                    emit("notifPerm", "{\"granted\":true}");
                } else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTI);
                } else {
                    emit("notifPerm", "{\"granted\":false}");
                }
            });
        }

        @JavascriptInterface
        public void openNotifSettings() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    startActivity(i);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pi.versionName;
            } catch (Exception e) {
                return "";
            }
        }
    }
}
