package com.fincom.app;

// Which items "Share to FinCom" may read (ShareInPlugin). Plain Java, so it is tested on the computer (ShareCheckTest).
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

final class ShareCheck {
    private ShareCheck() {}

    // Why a shared item is refused, or null when it may be read. Any app can send FinCom's activity an intent, so only a
    // content:// item another app offers is read: never a file:// path (it would be read with FinCom's own rights, the
    // web view's storage and its sign-in among them), never FinCom's own provider, and only a photo or a PDF.
    static String refuse(String scheme, String authority, String type, String pkg) {
        if (!"content".equals(scheme)) return "not a content item";
        if (authority == null || authority.isEmpty()) return "no provider";
        if (authority.equals(pkg) || authority.startsWith(pkg + ".")) return "FinCom's own files";
        if (type == null || !(type.startsWith("image/") || type.equals("application/pdf"))) return "not a photo or PDF";
        return null;
    }

    // copies at most max bytes; false when the item is bigger (the caller deletes what was written)
    static boolean copyCapped(InputStream in, OutputStream os, long max) throws IOException {
        byte[] buf = new byte[65536];
        long total = 0;
        for (int n; (n = in.read(buf)) > 0; ) {
            total += n;
            if (total > max) return false;
            os.write(buf, 0, n);
        }
        return true;
    }
}
