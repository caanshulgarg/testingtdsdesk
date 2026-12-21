package com.fincom.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import org.junit.Test;

public class ShareCheckTest {
    private static final String PKG = "com.fincom.app";

    @Test
    public void readsAPhotoOrPdfFromAnotherApp() {
        assertNull(ShareCheck.refuse("content", "com.whatsapp.provider.media", "image/jpeg", PKG));
        assertNull(ShareCheck.refuse("content", "com.android.providers.downloads.documents", "application/pdf", PKG));
    }

    @Test
    public void refusesAFilePath() {
        assertEquals("not a content item", ShareCheck.refuse("file", null, "image/jpeg", PKG));
        assertNotNull(ShareCheck.refuse(null, "x", "image/jpeg", PKG));
    }

    @Test
    public void refusesFinComsOwnFiles() {
        assertEquals("FinCom's own files", ShareCheck.refuse("content", PKG + ".fileprovider", "image/jpeg", PKG));
        assertEquals("FinCom's own files", ShareCheck.refuse("content", PKG, "image/jpeg", PKG));
        assertEquals("FinCom's own files", ShareCheck.refuse("content", PKG + ".anything", "application/pdf", PKG));
    }

    @Test
    public void refusesNoProvider() {
        assertEquals("no provider", ShareCheck.refuse("content", "", "image/png", PKG));
    }

    @Test
    public void refusesOtherTypes() {
        assertEquals("not a photo or PDF", ShareCheck.refuse("content", "com.other", "text/html", PKG));
        assertEquals("not a photo or PDF", ShareCheck.refuse("content", "com.other", null, PKG));
        assertEquals("not a photo or PDF", ShareCheck.refuse("content", "com.other", "application/pdfx", PKG));
    }

    @Test
    public void copiesUpToTheCapAndRefusesMore() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(ShareCheck.copyCapped(new ByteArrayInputStream(new byte[100]), out, 100));
        assertEquals(100, out.size());
        assertFalse(ShareCheck.copyCapped(new ByteArrayInputStream(new byte[101]), new ByteArrayOutputStream(), 100));
        assertFalse(ShareCheck.copyCapped(new ByteArrayInputStream(new byte[200000]), new ByteArrayOutputStream(), 70000));
    }
}
