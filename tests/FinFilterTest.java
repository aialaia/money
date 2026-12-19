// javac -d /tmp/ff app/src/main/java/kr/gagyebu/app/FinFilter.java tests/FinFilterTest.java && java -cp /tmp/ff FinFilterTest
import kr.gagyebu.app.FinFilter;

public class FinFilterTest {
    static int fail = 0;

    static void check(String name, boolean got, boolean exp) {
        if (got != exp) { fail++; System.out.println("✗ " + name + " 기대=" + exp + " 결과=" + got); }
        else System.out.println("✓ " + name + " → " + (got ? "담기" : "빼기"));
    }

    public static void main(String[] a) {
        // ----- 문자 -----
        check("카드 승인 문자", FinFilter.acceptSms("15447200", "[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)12/17 12:30 스타벅스 누적1,234,567원"), true);
        check("은행 출금 문자", FinFilter.acceptSms("1588-9999", "[Web발신]\n[KB]12/17 12:30\n123456**789\n스타벅스\n체크카드출금\n12,000\n잔액1,234,567"), true);
        check("농협 입금", FinFilter.acceptSms("15882100", "[Web발신]\n농협 입금50,000원\n12/17 12:30 351-****-1234-53 홍길동 잔액1,234,567원"), true);
        check("친구 문자 (010)", FinFilter.acceptSms("010-1234-5678", "어제 밥값 12,000원 이체했어 확인해줘 국민은행"), false);
        check("친구 +82 번호", FinFilter.acceptSms("+821012345678", "신한카드로 30,000원 결제했어"), false);
        check("광고 문자", FinFilter.acceptSms("15447200", "(광고)[신한카드] 연말 최대 50,000원 캐시백! 결제 시 지급"), false);
        check("인증번호", FinFilter.acceptSms("15447200", "[신한카드] 인증번호 123456 결제"), false);
        check("포인트 안내 (입출금 말 없음)", FinFilter.acceptSms("15881688", "[KB국민카드] 이번 달 포인트 1,200점 적립 안내 잔여 15,000원"), false);
        check("택배 문자", FinFilter.acceptSms("15881255", "[CJ대한통운] 고객님의 상품이 배송 완료되었습니다. 결제금액 12,000원"), false);
        // ----- 카카오톡 -----
        check("카톡 카드 알림톡", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "신한카드", "[신한카드] 승인 홍*동님 23,800원 일시불 12/17 13:02 배달의민족", false), true);
        check("카톡 은행 채널", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "KB국민은행", "출금 50,000원 관리비 잔액 1,000,000원", false), true);
        check("카톡 친구 대화", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "엄마", "국민은행으로 50,000원 입금했어", false), false);
        check("카톡 단톡방", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "우리카드 모임", "회비 30,000원 이체 부탁해요 우리은행", true), false);
        check("카톡 친구가 카드 얘기", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "김철수", "신한카드 결제 12,000원 나왔어", false), false);
        // ----- 은행·카드 앱 -----
        check("카카오뱅크 앱", FinFilter.acceptNotification("com.kakaobank.channel", "카카오뱅크", "카카오뱅크", "출금 15,000원\n홍길동 | 잔액 100,000원", false), true);
        check("토스 앱 (기관 이름 없음)", FinFilter.acceptNotification("viva.republica.toss", "토스", "송금 완료", "홍길동님에게 10,000원을 보냈어요", false), true);
        check("KB스타뱅킹", FinFilter.acceptNotification("com.kbstar.kbbank", "KB스타뱅킹", "입금", "급여 3,000,000원이 입금되었습니다", false), true);
        check("토스 들어왔어요", FinFilter.acceptNotification("viva.republica.toss", "토스", "토스뱅크", "내 토스뱅크 통장에 50,000원이 들어왔어요", false), true);
        check("토스 나갔어요", FinFilter.acceptNotification("viva.republica.toss", "토스", "토스뱅크", "토스뱅크 통장에서 30,000원이 나갔어요", false), true);
        check("카카오뱅크 세이프박스 꺼내기", FinFilter.acceptNotification("com.kakaobank.channel", "카카오뱅크", "카카오뱅크", "세이프박스에서 50,000원 꺼내기 완료", false), true);
        check("카카오뱅크 저금통", FinFilter.acceptNotification("com.kakaobank.channel", "카카오뱅크", "저금통", "저금통에 1,234원이 모였어요", false), true);
        check("토스 나눠모으기", FinFilter.acceptNotification("viva.republica.toss", "토스", "토스뱅크", "나눠모으기 통장에 30,000원 모았어요", false), true);
        check("카톡 친구 저금통 얘기", FinFilter.acceptNotification("com.kakao.talk", "카카오톡", "엄마", "저금통에 10,000원 모았어 카카오뱅크", false), false);
        check("토스 앱 광고", FinFilter.acceptNotification("viva.republica.toss", "토스", "이벤트", "(광고) 10,000원 받기 지금 결제하면", false), false);
        check("토스 앱 혜택 안내 (입출금 말 없음)", FinFilter.acceptNotification("viva.republica.toss", "토스", "혜택", "오늘 10,000원 혜택이 기다려요", false), false);
        // ----- 다른 앱 -----
        check("쇼핑앱 알림", FinFilter.acceptNotification("com.coupang.mobile", "쿠팡", "주문 완료", "결제금액 23,000원 (신한카드)", false), false);
        check("라인 메신저", FinFilter.acceptNotification("jp.naver.line.android", "LINE", "KB국민은행", "출금 50,000원", false), false);
        check("지메일", FinFilter.acceptNotification("com.google.android.gm", "Gmail", "신한카드", "이용대금 명세서 결제 345,000원", false), false);
        check("삼성월렛 (카드 문자와 겹쳐서 빼기)", FinFilter.acceptNotification("com.samsung.android.spay", "Samsung Wallet", "결제 완료", "신한카드 12,000원 결제", false), false);
        // ----- 문자 앱 알림 (장문 문자) -----
        check("문자 앱: 카드사 번호", FinFilter.acceptNotification("com.samsung.android.messaging", "메시지", "1544-7200", "[Web발신]\n[신한카드] 승인 홍*동님 123,000원 일시불 12/17 쿠팡", false), true);
        check("문자 앱: 저장된 이름 '신한카드'", FinFilter.acceptNotification("com.google.android.apps.messaging", "Messages", "신한카드", "[Web발신] 신한카드(1234)승인 12,000원", false), true);
        check("문자 앱: 친구 이름", FinFilter.acceptNotification("com.samsung.android.messaging", "메시지", "김철수", "신한카드로 12,000원 결제했어", false), false);
        check("문자 앱: 친구 번호", FinFilter.acceptNotification("com.samsung.android.messaging", "메시지", "010-1234-5678", "국민은행 50,000원 입금했어", false), false);
        System.out.println(fail == 0 ? "\n모두 통과" : "\n" + fail + "개 실패");
        System.exit(fail == 0 ? 0 : 1);
    }
}
