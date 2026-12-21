package com.fincom.app;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

// "Share to FinCom" (next-mobile): images and PDFs shared from another app (AndroidManifest.xml intent filters) are copied
// into the app's cache, and the page takes them (ShareIn.take(), src/native/app.js) and reads them as uploaded bills.
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    private static final List<JSObject> pending = new ArrayList<>();

    @Override
    public void load() {
        if (grab(getContext(), getActivity().getIntent())) getActivity().setIntent(new Intent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (grab(getContext(), intent)) notifyListeners("shared", new JSObject(), true);
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSArray files = new JSArray();
        synchronized (pending) {
            for (JSObject o : pending) files.put(o);
            pending.clear();
        }
        JSObject r = new JSObject();
        r.put("files", files);
        call.resolve(r);
    }

    private static boolean grab(Context c, Intent intent) {
        if (intent == null) return false;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> l = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (l != null) uris.addAll(l);
        }
        boolean any = false;
        // shortcut: the copies stay in the cache until Android clears it; delete them once read if space becomes a problem
        File dir = new File(c.getCacheDir(), "shared");
        dir.mkdirs();
        for (Uri u : uris) {
            String name = "shared", type = c.getContentResolver().getType(u);
            try (Cursor q = c.getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (q != null && q.moveToFirst() && q.getString(0) != null) name = q.getString(0);
            } catch (Exception e) {
                // a plain name is enough
            }
            name = name.replaceAll("[^A-Za-z0-9._ -]", "_");
            File out = new File(dir, System.currentTimeMillis() + "-" + name);
            try (InputStream in = c.getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(out)) {
                if (in == null) continue;
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) os.write(buf, 0, n);
            } catch (Exception e) {
                continue;
            }
            JSObject o = new JSObject();
            o.put("path", out.getAbsolutePath());
            o.put("name", name);
            o.put("type", type == null ? "" : type);
            synchronized (pending) { pending.add(o); }
            any = true;
        }
        return any;
    }
}
