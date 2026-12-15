//! Operator-initiated exports. The webview never supplies a destination path.
//! These files are outside the vault and must not replace any existing file.
use std::path::Path;
use std::io::Write;
use base64::{engine::general_purpose::STANDARD, Engine};

fn checked_movie(input:&str)->Result<Vec<u8>,String>{
    let invalid="Expected a local VP8 WebM movie of at most 32 MiB.";
    if input.len()>44_739_244{return Err(invalid.into())}
    let data=STANDARD.decode(input).map_err(|_|invalid)?;
    if data.len()>32*1024*1024 || data.len()<128 ||
        !data.starts_with(&[0x1a,0x45,0xdf,0xa3]) ||
        !data[..64].windows(4).any(|w|w==b"webm") ||
        !data[..data.len().min(256)].windows(5).any(|w|w==b"V_VP8"){
        return Err(invalid.into());
    }
    Ok(data)
}

// Accept the exact quoted, one-line-per-record CSV emitted by the local adapter.
// Negative numbers are allowed. Potential formulas must already be neutralized.
fn checked_csv(text:&str)->Result<Vec<u8>,String>{
    let invalid="Expected a bounded, quoted table with no active formulas.";
    if text.len()>512*1024 || text.is_empty(){return Err(invalid.into())}
    let mut width=None;
    for (index,line) in text.split("\r\n").enumerate(){
        if index>200 || line.chars().any(char::is_control){return Err(invalid.into())}
        let mut chars=line.chars().peekable();
        let mut count=0;
        loop{
            if chars.next()!=Some('"'){return Err(invalid.into())}
            let mut field=String::new();
            loop{
                match chars.next(){
                    Some('"') if chars.peek()==Some(&'"')=>{chars.next();field.push('"');}
                    Some('"')=>break,
                    Some(c)=>field.push(c),
                    None=>return Err(invalid.into())
                }
            }
            let start=field.trim_start();
            if start.starts_with(['=', '+', '-', '@', '＝','＋','－','＠']) &&
                !(start.starts_with('-') && start.parse::<f64>().is_ok_and(|n|n.is_finite())){
                return Err(invalid.into());
            }
            count+=1;
            if count>10{return Err(invalid.into())}
            match chars.next(){None=>break,Some(',')=>(),_=>return Err(invalid.into())}
        }
        if *width.get_or_insert(count)!=count{return Err(invalid.into())}
    }
    Ok(format!("\u{feff}{text}").into_bytes())
}

fn write_new(path:&Path,vault:&Path,ext:&str,data:&[u8])->Result<(),String>{
    let name=path.file_name().and_then(|s|s.to_str()).ok_or("Choose a valid file name.")?;
    let stem=name.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    if name.contains(':') || !path.extension().is_some_and(|s|s.eq_ignore_ascii_case(ext))
        || matches!(stem.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$")
        || ((stem.starts_with("COM")||stem.starts_with("LPT"))&&stem.chars().count()==4) {
        return Err(format!("Choose a new .{ext} file."));
    }
    let folder=path.parent().and_then(|p|p.canonicalize().ok()).ok_or("The selected folder is unavailable.")?;
    let outside="Choose a folder outside the Olympus vault.";
    if vault.try_exists().map_err(|_|outside)?{
        let root=vault.canonicalize().map_err(|_|outside)?;
        if folder.ancestors().any(|p|p==root || p.to_string_lossy().to_lowercase()==root.to_string_lossy().to_lowercase()){
            return Err(outside.into());
        }
    }
    let target=folder.join(name);
    let mut file=std::fs::OpenOptions::new().write(true).create_new(true).open(&target)
        .map_err(|e|if e.kind()==std::io::ErrorKind::AlreadyExists{
            "That name is already in use. Choose another name.".to_string()
        }else{format!("Could not create the export. {e}")})?;
    file.write_all(data).and_then(|_|file.sync_all())
        .map_err(|e|format!("The export did not finish. A partial file may remain. {e}"))
}

#[tauri::command]
pub async fn save_armory_export(kind:String,payload:String)->Result<bool,String>{
    if super::acceptance::acceptance_dir().is_some(){
        return Err("Exports are disabled in the acceptance profile.".into());
    }
    let (label,ext,bytes)=tauri::async_runtime::spawn_blocking(move||match kind.as_str(){
        "scene"=>checked_movie(&payload).map(|data|("WebM video","webm",data)),
        "table"=>checked_csv(&payload).map(|data|("CSV table","csv",data)),
        _=>Err("Unsupported export.".to_string())
    }).await.map_err(|_|"Could not prepare export.")??;
    let chosen=rfd::AsyncFileDialog::new().set_title("Save a new Olympus export outside the vault")
        .add_filter(label,&[ext]).set_file_name(format!("Olympus.{ext}")).save_file().await;
    let Some(file)=chosen else{return Ok(false)};
    let path=file.path().to_owned();
    tauri::async_runtime::spawn_blocking(move||write_new(&path,&super::get_vault_path(),ext,&bytes))
        .await.map_err(|_|"Could not complete export.")??;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_creates_only_new_operator_named_files_outside_the_vault(){
        let folder=std::env::temp_dir().join(format!("olympus-output-{}",super::super::delegation::run_id()));
        let vault=folder.join("vault");
        std::fs::create_dir_all(&vault).unwrap();
        let safe=folder.join("story.csv");
        assert!(write_new(&safe,&vault,"csv",b"first").is_ok());
        assert!(write_new(&safe,&vault,"csv",b"changed").is_err());
        assert_eq!(std::fs::read(&safe).unwrap(),b"first");
        for path in [vault.join("no.csv"),folder.join("bad.exe"),folder.join("noext"),folder.join("x:bad.csv")] {
            assert!(write_new(&path,&vault,"csv",b"test").is_err());
            assert!(!path.exists());
        }
        std::fs::remove_file(safe).unwrap();
        std::fs::remove_dir(vault).unwrap();
        std::fs::remove_dir(folder).unwrap();
    }

    #[test]
    #[ignore = "Generate synthetic preview bytes with test-armory-recall-browser.mjs first"]
    fn accepts_preview_ipc_payloads(){
        let output=Path::new(env!("CARGO_MANIFEST_DIR")).join("../output/armory-recall");
        let movie=std::fs::read(output.join("preview.webm")).unwrap();
        let csv=std::fs::read_to_string(output.join("preview.csv")).unwrap();
        assert_eq!(checked_movie(&STANDARD.encode(&movie)).unwrap(),movie);
        assert!(checked_csv(&csv).unwrap().ends_with(csv.as_bytes()));
    }

    #[test]
    fn export_rejects_non_movies_and_spreadsheet_formulas(){
        assert!(checked_movie("bm90IGEgdmlkZW8=").is_err());
        assert!(checked_movie("not-base64").is_err());
        for text in ["","=cmd","\"=1+2\"","\"  +2\"","\"A\",\"\u{ff20}test\"","\"hello\nworld\"","\"foo\";=1+1","\"a\"\r\n\"-test\""]{
            assert!(checked_csv(text).is_err(),"{text}");
        }
        let table="\"A\",\"B\"\r\n\"'=2+2\",\"-3\"\r\n\"a\"\"b\",\"你好\"";
        assert!(checked_csv(table).unwrap().ends_with(table.as_bytes()));
    }
}
