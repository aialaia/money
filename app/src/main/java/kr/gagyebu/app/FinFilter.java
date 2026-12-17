package kr.gagyebu.app;

import java.util.regex.Pattern;

/** 금액과 금융 단어가 함께 있는 문자·알림만 골라냅니다. (개인 대화는 담지 않기 위해) */
public final class FinFilter {
    private static final Pattern MONEY = Pattern.compile(
            "\\d{1,3}(,\\d{3})+|\\d+\\s*원"
                    // 해외 결제: USD 12.50, $12.50, 1,200엔
                    + "|(USD|JPY|EUR|CNY|GBP|HKD|TWD|VND|THB|SGD|AUD|CAD|PHP)\\s*\\d|[$€£¥]\\s*\\d|\\d\\s*(USD|달러|엔|유로|위안)");
    private static final Pattern KEYWORD = Pattern.compile(
            "승인|결제|출금|입금|이체|취소|사용|체크카드|납부|환불|매수|매도|체결|급여|잔액|누적|구매|판매");
    private static final Pattern AD = Pattern.compile("\\(광고\\)|\\[광고\\]");

    private FinFilter() {}

    public static boolean looksFinancial(String text) {
        if (text == null || text.length() < 4) return false;
        if (AD.matcher(text).find()) return false;
        return MONEY.matcher(text).find() && KEYWORD.matcher(text).find();
    }
}
