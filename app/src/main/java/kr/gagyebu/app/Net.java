package kr.gagyebu.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 주식 현재가·환율·새 버전 번호처럼 API 키 없이 공개된 정보만 가져옵니다.
 * 가계부 내용은 보내지 않고, 정해 둔 주소(아래 목록)에만 연결해요.
 */
final class Net {
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList(
            "m.stock.naver.com",
            "api.stock.naver.com",
            "polling.finance.naver.com",
            "ac.stock.naver.com",
            "query1.finance.yahoo.com",
            "query2.finance.yahoo.com",
            "open.er-api.com",
            "api.frankfurter.app",
            "api.frankfurter.dev",
            // 새 버전 확인 (깃허브에 올라온 최신 버전 번호만 봐요)
            "api.github.com"
    ));
    private static final int MAX_BYTES = 1024 * 1024;

    private Net() {}

    static final class Res {
        int status;
        String body = "";
    }

    static Res get(String url) throws IOException {
        URL u = new URL(url);
        if (!"https".equals(u.getProtocol()) || !HOSTS.contains(u.getHost())) {
            throw new IOException("허용되지 않은 주소예요");
        }
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        try {
            c.setConnectTimeout(8000);
            c.setReadTimeout(10000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36");
            c.setRequestProperty("Accept", "application/json, text/plain, */*");
            c.setRequestProperty("Accept-Language", "ko-KR,ko;q=0.9,en;q=0.8");
            Res r = new Res();
            r.status = c.getResponseCode();
            InputStream in = r.status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                try (InputStream s = in) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = s.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        if (out.size() > MAX_BYTES) break;
                    }
                    r.body = new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            }
            return r;
        } finally {
            c.disconnect();
        }
    }
}
