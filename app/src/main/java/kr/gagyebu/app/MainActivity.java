package kr.gagyebu.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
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

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class MainActivity extends Activity {
    private static final int REQ_SAVE = 11;
    private static final int REQ_OPEN = 12;
    private static final int REQ_TREE = 13;
    private static final int REQ_SMS = 21;
    private static final String PREFS = "app";
    private static final String KEY_TREE = "backupTree";

    private static WeakReference<MainActivity> current = new WeakReference<>(null);

    private WebView web;
    private String pendingSaveText;

    /** 문자·알림이 새로 들어오면 열려 있는 화면에 알려 줍니다. */
    static void notifyNewPending() {
        final MainActivity a = current.get();
        if (a == null || a.isFinishing()) return;
        a.runOnUiThread(() -> a.emit("pending", "{}"));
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

    private boolean hasSms() {
        return checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_SMS) {
            emit("smsPermission", "{\"granted\":" + hasSms() + "}");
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
                    if (body != null && FinFilter.looksFinancial(body)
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
                if (!body.isEmpty() && FinFilter.looksFinancial(body)
                        && Store.addPending(this, "sms", "", "", body, date)) {
                    added++;
                }
            }
        }
        return added;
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
