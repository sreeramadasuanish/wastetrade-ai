package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.exception.DomainException;
import org.springframework.http.HttpStatus;

import javax.sound.sampled.*;
import java.io.*;
import java.util.Base64;

// A provider response may contain several WAV files. Join frames, never RIFF headers.
final class SpeechAudio {
    private static final int MAX_BYTES = 16 * 1024 * 1024;
    private final ByteArrayOutputStream frames = new ByteArrayOutputStream();
    private AudioFormat format;

    static DomainException invalid() {
        return new DomainException(HttpStatus.BAD_GATEWAY, "AI_INVALID_AUDIO",
                "Speech returned unusable audio. Retry or keep reading.");
    }

    void append(String encoded) {
        if (encoded.isBlank() || encoded.length() > MAX_BYTES * 4 / 3 + 4) throw invalid();
        try {
            byte[] wav = Base64.getDecoder().decode(encoded);
            if (wav.length < 44 || !new String(wav,0,4,java.nio.charset.StandardCharsets.US_ASCII).equals("RIFF")
                    || !new String(wav,8,4,java.nio.charset.StandardCharsets.US_ASCII).equals("WAVE")) throw invalid();
            try (var in = AudioSystem.getAudioInputStream(new ByteArrayInputStream(wav))) {
                var current = in.getFormat();
                if (!AudioFormat.Encoding.PCM_SIGNED.equals(current.getEncoding()) || current.getChannels()!=1
                        || current.getSampleSizeInBits()!=16 || current.getFrameSize()!=2 || current.isBigEndian()
                        || current.getSampleRate()!=22050 || (format!=null && !format.matches(current))) throw invalid();
                format = current;
                long n = in.getFrameLength();
                if (n<=0 || n>(MAX_BYTES-frames.size())/2 || n*2>wav.length) throw invalid();
                int before = frames.size();
                in.transferTo(frames);
                if (frames.size()-before!=n*2) throw invalid();
            }
        } catch (IOException | UnsupportedAudioFileException | IllegalArgumentException e) {
            throw invalid();
        }
    }

    byte[] finish() {
        if (format==null || frames.size()==0) throw invalid();
        try (var in = new AudioInputStream(new ByteArrayInputStream(frames.toByteArray()),format,frames.size()/2);
             var out = new ByteArrayOutputStream()) {
            AudioSystem.write(in, AudioFileFormat.Type.WAVE, out);
            return out.toByteArray();
        } catch (IOException e) {
            throw invalid();
        }
    }
}
