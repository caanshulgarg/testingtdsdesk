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

    // the largest file taken in (a bill's photo or PDF, or a statement)
    static final long MAX_BYTES = 25L * 1024 * 1024;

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
        File dir = new File(c.getCacheDir(), "shared");
        dir.mkdirs();
        for (Uri u : uris) {
            String type = c.getContentResolver().getType(u);
            if (ShareCheck.refuse(u.getScheme(), u.getAuthority(), type, c.getPackageName()) != null) continue;
            String name = "shared";
            try (Cursor q = c.getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (q != null && q.moveToFirst() && q.getString(0) != null) name = q.getString(0);
            } catch (Exception e) {
                // a plain name is enough
            }
            name = name.replaceAll("[^A-Za-z0-9._ -]", "_");
            File out = new File(dir, System.currentTimeMillis() + "-" + name);
            boolean whole = false;
            try (InputStream in = c.getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(out)) {
                if (in != null) whole = ShareCheck.copyCapped(in, os, MAX_BYTES);
            } catch (Exception e) {
                whole = false;
            }
            if (!whole) { out.delete(); continue; }   // too big, or not readable: nothing half-copied is left
            JSObject o = new JSObject();
            o.put("path", out.getAbsolutePath());
            o.put("name", name);
            o.put("type", type);
            synchronized (pending) { pending.add(o); }
            any = true;
        }
        return any;
    }

    // the page has read the shared files (src/native/app.js): their copies go
    @PluginMethod
    public void clear(PluginCall call) {
        File[] l = new File(getContext().getCacheDir(), "shared").listFiles();
        if (l != null) for (File f : l) f.delete();
        call.resolve();
    }
}
