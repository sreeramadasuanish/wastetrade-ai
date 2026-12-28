package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.encryption.*;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionJavaScript;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.io.ByteArrayOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class PdfReviewTest {
    private final EditorSettings limits = new EditorSettings(null);
    PdfReviewTest() { limits.bytes=5242880; limits.pages=10; }

    private MockMultipartFile pdf(int pages,boolean encrypted,boolean active) throws Exception {
        try (var doc=new PDDocument();var out=new ByteArrayOutputStream()) {
            for(int i=0;i<pages;i++) doc.addPage(new PDPage());
            if(encrypted) doc.protect(new StandardProtectionPolicy("owner","reader",new AccessPermission()));
            if(active) doc.getDocumentCatalog().setOpenAction(new PDActionJavaScript("void(0)"));
            doc.save(out);
            return new MockMultipartFile("file","sample.pdf","application/pdf",out.toByteArray());
        }
    }
    @Test void acceptsStaticPdf() throws Exception { assertEquals(2,PdfReview.read(pdf(2,false,false),limits).pages()); }
    @Test void rejectsEncryptedPdf() { assertThrows(BadRequestException.class,()->PdfReview.read(pdf(1,true,false),limits)); }
    @Test void rejectsActivePdf() { assertThrows(BadRequestException.class,()->PdfReview.read(pdf(1,false,true),limits)); }
    @Test void rejectsTooManyPages() { assertThrows(BadRequestException.class,()->PdfReview.read(pdf(11,false,false),limits)); }
}
