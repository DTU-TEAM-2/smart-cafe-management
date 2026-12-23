package vn.codegym.smartcafe.common;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

public final class ShortCodes {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final char[] ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ".toCharArray();
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("yyMMdd").withZone(VN_ZONE);

    private ShortCodes() {}

    public static String billCode(Instant instant) {
        return generate("HD", instant);
    }

    public static String sessionCode(Instant instant) {
        return generate("PH", instant);
    }

    public static String orderCode(Instant instant) {
        return generate("OD", instant);
    }

    private static String generate(String prefix, Instant instant) {
        String date = DATE_FMT.format(instant != null ? instant : Instant.now());
        StringBuilder suffix = new StringBuilder(4);
        for (int i = 0; i < 4; i++) {
            suffix.append(ALPHABET[RANDOM.nextInt(ALPHABET.length)]);
        }
        return prefix + "-" + date + "-" + suffix;
    }
}
