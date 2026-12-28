package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.BadRequestException;
import org.apache.pdfbox.cos.*;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdfparser.PDFParser;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;

record PdfReview(byte[] bytes, int pages) {
    private static final Set<String> UNSAFE=Set.of("JavaScript","JS","OpenAction","AA","Launch","EmbeddedFiles",
            "EmbeddedFile","RichMedia","XFA","AcroForm","SubmitForm","ImportData","GoToR","GoToE","FileAttachment",
            "Sound","Movie","URI","Filespec","Rendition","Encrypt");
    private static BadRequestException reject() {
        return new BadRequestException("Choose a valid, unencrypted, static PDF without scripts, links, forms or attachments.");
    }
    static PdfReview read(MultipartFile file, EditorSettings limits) {
        if (file.isEmpty() || file.getSize()>limits.bytes || !"application/pdf".equalsIgnoreCase(file.getContentType())
                || !Objects.toString(file.getOriginalFilename(),"").toLowerCase(Locale.ROOT).endsWith(".pdf"))
            throw new BadRequestException("Select one PDF within the file size limit.");
        try {
            var bytes=file.getBytes();
            if (bytes.length<12 || bytes.length>limits.bytes ||
                    !new String(bytes,0,5,StandardCharsets.US_ASCII).equals("%PDF-")) throw reject();
            try (var input=new RandomAccessReadBuffer(bytes); var pdf=new PDFParser(input).parse(false)) {
                if (pdf.isEncrypted() || pdf.getDocument().getXrefTable().size()>20000) throw reject();
                int pages=pdf.getNumberOfPages();
                if (pages<1 || pages>limits.pages)
                    throw new BadRequestException("The PDF must have 1 to "+limits.pages+" pages.");
                // Inspect references without rendering pages or expanding image streams.
                var seen=Collections.newSetFromMap(new IdentityHashMap<COSBase,Boolean>());
                var todo=new ArrayDeque<COSBase>();
                todo.add(pdf.getDocument().getTrailer());
                int remaining=100000;
                while(!todo.isEmpty()) {
                    var object=todo.removeLast();
                    if (!seen.add(object)) continue;
                    if (object instanceof COSObject ref) {
                        if (ref.getObject()!=null) todo.add(ref.getObject());
                    } else if (object instanceof COSDictionary dict) {
                        if ((remaining-=dict.size())<0) throw reject();
                        for (var k:dict.keySet()) {
                            if (UNSAFE.contains(k.getName())) throw reject();
                            if (dict.getItem(k)!=null) todo.add(dict.getItem(k));
                        }
                    } else if (object instanceof COSArray array) {
                        if ((remaining-=array.size())<0) throw reject();
                        for (var node:array) if (node!=null) todo.add(node);
                    } else if (object instanceof COSName name && UNSAFE.contains(name.getName())) throw reject();
                }
                int actual=0;
                for (var page:pdf.getPages()) if (++actual>pages || page.getMediaBox()==null) throw reject();
                if (actual!=pages) throw reject();
                return new PdfReview(bytes,pages);
            }
        } catch (BadRequestException ex) { throw ex; }
        catch (IOException | RuntimeException | StackOverflowError ex) { throw reject(); }
    }
}
