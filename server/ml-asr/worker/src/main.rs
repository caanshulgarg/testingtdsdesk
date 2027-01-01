// fincom-asr-worker: TinyASR on this server's CPU, spoken to only by asr_server.py over stdin/stdout (never the network).
// Usage: fincom-asr-worker <models dir> <threads>   (the dir holds en.tzf, hi.tzf, silero_vad.onnx, tinylid.bin, unpacked)
// Per request, on stdin: one line "<lang> <samples> <phrases>\n" (lang: en | hi | auto), then <phrases> lines (names to
// bias towards), then <samples> x f32 little-endian (mono 16 kHz). On stdout: one line "OK <lang>\t<text>" or "ERR <why>".
// auto: tinylid hears the language: en, hi (and ur, as hi) or mr are recognized; anything else is ERR, so the caller
// falls back to Whisper. The answer's <lang> is the one recognized in.
use std::io::{BufRead, Read, Write};
use tinyasr::{Models, Transcription, lid};

fn text(m: &Models, lang: &str, pcm: &[f32], phrases: &[&str]) -> Result<String, String> {
    let mut t = Transcription::new(m, lang, tinyasr::DEFAULT_BEAM)?;
    if !phrases.is_empty() { t.set_context_phrases(phrases, 0.0); }
    t.push(pcm);
    t.finish();
    let mut out = String::new();
    for piece in t {
        for w in piece {
            if !out.is_empty() && !w.join { out.push(' '); }
            out.push_str(&w.text);
        }
    }
    Ok(out.replace(['\n', '\r', '\t'], " "))
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let dir = std::path::Path::new(a.get(1).map(String::as_str).unwrap_or("."));
    let threads: usize = a.get(2).and_then(|s| s.parse().ok()).unwrap_or(2);
    let vad = dir.join("silero_vad.onnx");
    let load = |f: &str| { let mut m = Models::load_file(dir.join(f), &vad).unwrap_or_else(|e| panic!("{f}: {e}")); m.set_threads(threads); m };
    let (en, hi) = (load("en.tzf"), load("hi.tzf"));
    let mut lid = lid::Model::from_file(dir.join("tinylid.bin")).expect("tinylid.bin");
    lid.set_vad(&std::fs::read(&vad).expect("vad")).expect("vad for tinylid");
    lid.set_threads(threads);
    eprintln!("fincom-asr-worker ready: en {:?}, hi {:?}", en.langs(), hi.langs());
    let (stdin, stdout) = (std::io::stdin(), std::io::stdout());
    let (mut inp, mut out) = (stdin.lock(), stdout.lock());
    let mut line = String::new();
    loop {
        line.clear();
        if inp.read_line(&mut line).unwrap_or(0) == 0 { return; }
        let f: Vec<&str> = line.split_whitespace().collect();
        let (Some(lang), Some(n), Some(k)) = (f.first().copied(), f.get(1).and_then(|s| s.parse::<usize>().ok()), f.get(2).and_then(|s| s.parse::<usize>().ok())) else { return };
        if n > 16_000 * 61 || k > 500 { return; }   // the caller's limits are 60 s and 300 names: anything bigger is a broken pipe
        let mut ph = Vec::with_capacity(k);
        for _ in 0..k { let mut p = String::new(); if inp.read_line(&mut p).unwrap_or(0) == 0 { return; } ph.push(p.trim().to_string()); }
        let mut raw = vec![0u8; n * 4];
        if inp.read_exact(&mut raw).is_err() { return; }
        let pcm: Vec<f32> = raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        let phrases: Vec<&str> = ph.iter().map(String::as_str).filter(|p| !p.is_empty()).collect();
        let lang = match lang {
            // every language tinylid knows, so Tamil or Gujarati is not forced into English or Hindi: those go to Whisper
            "auto" => match lid.detect(&pcm, &[]).map(|(l, _)| l) {
                Some(l) if l == "en" => "en",
                Some(l) if l == "hi" || l == "ur" => "hi",   // Hinglish is often heard as Urdu (they sound alike)
                Some(l) if l == "mr" => "mr",
                Some(l) => { let _ = writeln!(out, "ERR heard {}", l.replace(char::is_whitespace, "")); let _ = out.flush(); continue; }
                None => { let _ = writeln!(out, "ERR no speech"); let _ = out.flush(); continue; }
            },
            "en" => "en",
            "hi" => "hi",
            _ => { let _ = writeln!(out, "ERR language"); let _ = out.flush(); continue; }
        };
        let r = text(if lang == "en" { &en } else { &hi }, lang, &pcm, &phrases);   // mr: the Hindi pack (hi-mr-ur)
        let _ = match r { Ok(t) => writeln!(out, "OK {lang}\t{t}"), Err(e) => writeln!(out, "ERR {}", e.replace('\n', " ")) };
        let _ = out.flush();
    }
}
