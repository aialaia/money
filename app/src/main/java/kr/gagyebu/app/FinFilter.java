package kr.gagyebu.app;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 입출금·결제 문자와 알림만 골라냅니다.
 * - 금액 + 입출금 단어 + 금융기관 이름이 모두 있어야 해요
 * - 개인 휴대폰 번호(010…)에서 온 문자, 카카오톡 친구·단톡방, 다른 메신저·메일은 담지 않아요
 * - 카카오톡은 은행·카드·증권 채널(알림톡)만 담아요
 */
public final class FinFilter {
    private static final Pattern MONEY = Pattern.compile(
            "\\d{1,3}(,\\d{3})+|\\d+\\s*원"
                    // 해외 결제: USD 12.50, $12.50, 1,200엔
                    + "|(USD|JPY|EUR|CNY|GBP|HKD|TWD|VND|THB|SGD|AUD|CAD|PHP)\\s*\\d|[$€£¥]\\s*\\d|\\d\\s*(USD|달러|엔|유로|위안)");
    /** 돈이 실제로 오간 말 */
    private static final Pattern TX = Pattern.compile(
            "승인|출금|입금|이체|결제|취소|환불|납부|인출|지급|매수|매도|체결|급여|송금|보냈|받았|충전|들어\\s*왔|나갔|빠져\\s*나"
                    + "|(카드|체크)[^\\n]{0,20}사용|사용\\s*(금액|승인|내역)"
                    + "|(구매|판매)[^\\n]{0,20}주|주[^\\n]{0,20}(구매|판매)");
    /** 금융기관 이름 */
    private static final Pattern INST = Pattern.compile(
            "은행|뱅크|카드|체크|증권|투자|페이|Pay|PAY|금고|신협|수협|우체국|농협|KB|NH|IBK|SC|씨티|신한|국민|우리|하나|기업"
                    + "|토스|미래에셋|키움|삼성|현대|롯데|BC|비씨|SOL|WON|캐피탈|저축|새마을|MG");
    /** 카카오톡·문자 앱 알림의 보낸 곳(제목)이 금융기관인지 */
    private static final Pattern FIN_SENDER = Pattern.compile(
            "은행|뱅크|카드|증권|페이|Pay|금고|신협|수협|우체국|농협|KB|NH|IBK|SOL|WON|토스|미래에셋|투자|캐피탈|저축");
    /** 은행·카드·증권·간편결제 앱 (앱 이름이나 패키지 이름) */
    private static final Pattern FIN_APP = Pattern.compile(
            "은행|뱅크|뱅킹|카드|페이|증권|투자|금고|신협|수협|우체국|스타뱅킹|SOL|WON|토스|올원|M-?Stock"
                    + "|kbstar|kbcard|kbank|shinhan|shcard|woori|nonghyup|nh\\.smart|nhallone|kakaobank|kakaopay|viva\\.republica"
                    + "|hanabank|hanacard|hanaskcard|ibk|samsungcard|hyundaicard|lottecard|bccard|miraeasset|citibank|standardchartered"
                    + "|epost|kfcc|cu\\.mobile|suhyup|toss", Pattern.CASE_INSENSITIVE);
    /** 통장 안 주머니 (카카오뱅크 세이프박스·저금통, 토스 나눠모으기 등) */
    private static final Pattern POCKET = Pattern.compile("세이프\\s*박스|저금통|나눠\\s*모으기|모으기\\s*통장|비상금\\s*통장|주머니");
    private static final Pattern POCKET_MOVE = Pattern.compile("옮겼|옮김|이동|모았|모였|채웠|꺼내|꺼냈|뺐|넣었");
    private static final Pattern AD = Pattern.compile("\\(광고\\)|\\[광고\\]");
    private static final Pattern OTP = Pattern.compile("인증\\s*번호|인증\\s*코드|OTP|본인\\s*확인");

    /** 카카오톡 */
    static final String KAKAO = "com.kakao.talk";
    /** 다른 메신저·메일·SNS: 개인 대화라서 담지 않아요 */
    private static final Set<String> DENY = new HashSet<>(Arrays.asList(
            "jp.naver.line.android", "org.telegram.messenger", "org.thunderdog.challegram", "com.whatsapp", "com.facebook.orca",
            "com.facebook.katana", "com.instagram.android", "com.discord", "com.Slack", "com.nhn.android.band",
            "com.microsoft.teams", "com.google.android.gm", "com.nhn.android.mail", "com.samsung.android.email.provider",
            "com.microsoft.office.outlook", "com.daum.android.mail", "com.kakao.yellowid", "com.twitter.android",
            "com.samsung.android.spay", "com.google.android.apps.walletnfcrel", "com.google.android.apps.nbu.paisa.user"));

    private FinFilter() {}

    /** 광고·인증번호가 아니고, 금액과 입출금 말이 있는지 */
    static boolean moneyTx(String text) {
        if (text == null || text.length() < 4) return false;
        if (AD.matcher(text).find()) return false;
        if (OTP.matcher(text).find() && !text.contains("원")) return false;
        if (!MONEY.matcher(text).find()) return false;
        // 통장 안 주머니(세이프박스·저금통·나눠모으기)로 옮긴 돈도 담아요
        return TX.matcher(text).find() || (POCKET.matcher(text).find() && POCKET_MOVE.matcher(text).find());
    }

    /** 글 내용만 볼 때: 금액 + 입출금 말 + 금융기관 이름이 모두 있어야 해요 */
    public static boolean looksFinancial(String text) {
        return moneyTx(text) && INST.matcher(text).find();
    }

    /** 010·011… 개인 휴대폰 번호 */
    static boolean isPersonalNumber(String s) {
        if (s == null) return false;
        String d = s.replaceAll("[^0-9+]", "");
        if (d.startsWith("+82")) d = "0" + d.substring(3);
        else if (d.startsWith("82") && d.length() >= 11) d = "0" + d.substring(2);
        d = d.replace("+", "");
        return d.matches("01[016789]\\d{7,8}");
    }

    /** 전화번호처럼 생긴 보낸 곳 (1588-1234, 02-123-4567 …) */
    static boolean isNumberLike(String s) {
        return s != null && s.replaceAll("[\\s\\-+#()]", "").matches("\\d{3,13}");
    }

    /** 문자(SMS): 개인 휴대폰 번호에서 온 건 [Web발신] 금융 문자가 아니면 담지 않아요 */
    public static boolean acceptSms(String sender, String body) {
        if (!looksFinancial(body)) return false;
        if (isPersonalNumber(sender) && (body == null || !body.contains("Web발신"))) return false;
        return true;
    }

    static boolean isSmsApp(String pkg, String label) {
        String p = pkg == null ? "" : pkg.toLowerCase(Locale.ROOT);
        String l = label == null ? "" : label;
        return p.contains("messaging") || p.contains(".mms") || p.endsWith("mms") || p.contains("message") || p.contains(".sms")
                || l.contains("메시지") || l.contains("문자") || l.equalsIgnoreCase("Messages");
    }

    /**
     * 알림
     * @param group 단톡방(여럿이 쓰는 대화방) 알림이면 true
     */
    public static boolean acceptNotification(String pkg, String appLabel, String title, String body, boolean group) {
        String t = title == null ? "" : title.trim();
        String full = t.isEmpty() ? body : t + "\n" + body;
        if (!moneyTx(full)) return false;
        if (pkg == null || DENY.contains(pkg)) return false;
        if (KAKAO.equals(pkg)) {
            // 카카오톡: 은행·카드·증권 채널이 보낸 알림톡만 (친구·단톡방 대화는 담지 않아요)
            return !group && !t.isEmpty() && FIN_SENDER.matcher(t).find() && !isPersonalNumber(t);
        }
        if (isSmsApp(pkg, appLabel)) {
            // 문자 앱의 장문 문자(LMS): 보낸 곳이 금융기관 이름이거나 대표번호일 때만
            if (!looksFinancial(full)) return false;
            if (isPersonalNumber(t)) return body != null && body.contains("Web발신");
            return FIN_SENDER.matcher(t).find() || isNumberLike(t);
        }
        // 은행·카드·증권·간편결제 앱: 앱이 곧 금융기관이라 글에 기관 이름이 없어도 돼요
        String app = (appLabel == null ? "" : appLabel) + " " + pkg;
        return FIN_APP.matcher(app).find();
    }
}
