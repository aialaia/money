package kr.gagyebu.app;

import android.content.ContentResolver;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.util.Base64;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * 화면 캡쳐 사진에서 글자를 읽습니다. (구글 ML Kit 한국어 모델, 휴대폰 안에서만 동작)
 * 스크롤 캡쳐처럼 아주 긴 사진은 위에서부터 조각내서 읽고, 글자 위치를 원래 사진 기준으로 돌려줍니다.
 * 반드시 백그라운드 스레드에서 불러야 해요.
 */
final class OcrHelper {
    private static final int MAX_WIDTH = 1600;
    private static final int TILE_OVERLAP = 240;

    private OcrHelper() {}

    static String recognize(Context c, Uri uri) {
        TextRecognizer rec = null;
        Bitmap bmp = null;
        try {
            bmp = decode(c.getContentResolver(), uri);
            if (bmp == null) return MainActivity.result(false, "사진을 열 수 없어요");
            int w = bmp.getWidth(), h = bmp.getHeight();
            rec = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());

            // 세로로 아주 길면 화면 비율(약 1:2.2) 조각으로 나눠 읽어요
            int tileH = Math.max(w * 2, 1600);
            JSONArray lines = new JSONArray();
            StringBuilder all = new StringBuilder();
            int y0 = 0;
            while (true) {
                int y1 = Math.min(h, y0 + tileH);
                boolean first = y0 == 0, last = y1 >= h;
                int ownStart = first ? 0 : y0 + TILE_OVERLAP / 2;
                int ownEnd = last ? h : y1 - TILE_OVERLAP / 2;
                Bitmap tile = (first && last) ? bmp : Bitmap.createBitmap(bmp, 0, y0, w, y1 - y0);
                Text text = Tasks.await(rec.process(InputImage.fromBitmap(tile, 0)));
                for (Text.TextBlock b : text.getTextBlocks()) {
                    for (Text.Line ln : b.getLines()) {
                        String t = ln.getText();
                        if (t == null || t.trim().isEmpty()) continue;
                        Rect r = ln.getBoundingBox();
                        int top = r == null ? 0 : r.top + y0, bottom = r == null ? 0 : r.bottom + y0;
                        int cy = (top + bottom) / 2;
                        if (r != null && (cy < ownStart || cy >= ownEnd)) continue;
                        JSONObject o = new JSONObject();
                        o.put("t", t);
                        o.put("x0", r == null ? 0 : r.left);
                        o.put("y0", top);
                        o.put("x1", r == null ? 0 : r.right);
                        o.put("y1", bottom);
                        lines.put(o);
                        all.append(t).append('\n');
                    }
                }
                if (tile != bmp) tile.recycle();
                if (last) break;
                y0 = y1 - TILE_OVERLAP;
            }

            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("w", w);
            out.put("h", h);
            out.put("text", all.toString());
            out.put("lines", lines);
            out.put("thumb", thumb(bmp));
            return out.toString();
        } catch (Throwable e) {
            String m = e.getMessage();
            return MainActivity.result(false, "글자를 읽지 못했어요" + (m == null ? "" : ": " + m));
        } finally {
            if (rec != null) {
                try {
                    rec.close();
                } catch (Exception ignored) {
                }
            }
            if (bmp != null) bmp.recycle();
        }
    }

    /** 사진을 읽고, 너무 크면 줄이고, 휴대폰으로 찍은 사진이면 방향을 바로 세웁니다. */
    private static Bitmap decode(ContentResolver cr, Uri uri) throws Exception {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        try (InputStream in = cr.openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, o);
        }
        if (o.outWidth <= 0 || o.outHeight <= 0) return null;
        int sample = 1;
        while (o.outWidth / (sample * 2) >= MAX_WIDTH) sample *= 2;
        BitmapFactory.Options o2 = new BitmapFactory.Options();
        o2.inSampleSize = sample;
        o2.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap bmp;
        try (InputStream in = cr.openInputStream(uri)) {
            bmp = BitmapFactory.decodeStream(in, null, o2);
        }
        if (bmp == null) return null;
        int deg = 0;
        try (InputStream in = cr.openInputStream(uri)) {
            if (in != null) {
                int ori = new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                if (ori == ExifInterface.ORIENTATION_ROTATE_90) deg = 90;
                else if (ori == ExifInterface.ORIENTATION_ROTATE_180) deg = 180;
                else if (ori == ExifInterface.ORIENTATION_ROTATE_270) deg = 270;
            }
        } catch (Exception ignored) {
        }
        if (deg != 0) {
            Matrix m = new Matrix();
            m.postRotate(deg);
            Bitmap r = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
            if (r != bmp) bmp.recycle();
            bmp = r;
        }
        return bmp;
    }

    /** 확인 화면에서 원본과 비교할 수 있게 작은 미리보기 그림을 만듭니다. */
    private static String thumb(Bitmap bmp) {
        try {
            int tw = Math.min(540, bmp.getWidth());
            int th = Math.round(bmp.getHeight() * (tw / (float) bmp.getWidth()));
            if (th > 4000) {
                th = 4000;
                tw = Math.max(1, Math.round(bmp.getWidth() * (th / (float) bmp.getHeight())));
            }
            Bitmap s = Bitmap.createScaledBitmap(bmp, tw, th, true);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            s.compress(Bitmap.CompressFormat.JPEG, 70, out);
            if (s != bmp) s.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable e) {
            return "";
        }
    }
}
