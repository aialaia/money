package kr.gagyebu.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/** 문자가 오면 금융기관이 보낸 입출금·결제 문자만 골라 '자동 인식 대기' 목록에 담습니다. */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        try {
            SmsMessage[] msgs = Telephony.Sms.Intents.getMessagesFromIntent(intent);
            if (msgs == null || msgs.length == 0) return;
            StringBuilder sb = new StringBuilder();
            String sender = "";
            for (SmsMessage m : msgs) {
                if (m == null) continue;
                if (sender.isEmpty() && m.getOriginatingAddress() != null) sender = m.getOriginatingAddress();
                String b = m.getMessageBody();
                if (b != null) sb.append(b);
            }
            String body = sb.toString();
            if (FinFilter.acceptSms(sender, body)) {
                if (Store.addPending(context, "sms", sender, "", body, System.currentTimeMillis())) {
                    MainActivity.notifyNewPending();
                }
            }
        } catch (Throwable ignored) {
        }
    }
}
