//! Local reusable analysis instructions. No execution or network access.
use super::persistence::Db;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;
const MAX_SKILL_INSTRUCTION_BYTES:usize=128*1024;
use super::armory_recall::Profile;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase")]
pub struct ResourceSkill {
    pub id: String,
    pub revision: i64,
    pub name: String,
    pub instructions: String,
    pub created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<Profile>,
}

const SELECT: &str = "SELECT s.id,s.name,s.instructions,s.created_at,a.profile,coalesce(v.revision,1)
    FROM resource_skills s LEFT JOIN armory_recall a ON a.skill_id=s.id LEFT JOIN armory_revisions v ON v.skill_id=s.id";

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<ResourceSkill> {
    let profile = r.get::<_, Option<String>>(4)?
        .map(|raw| serde_json::from_str(&raw).map_err(|e|
            rusqlite::Error::FromSqlConversionFailure(4, rusqlite::types::Type::Text, Box::new(e))))
        .transpose()?;
    Ok(ResourceSkill {
        id: r.get(0)?, name: r.get(1)?, instructions: r.get(2)?,
        created_at: r.get(3)?, profile, revision:r.get(5)?,
    })
}

pub fn read_skills(c: &Connection) -> Result<Vec<ResourceSkill>, String> {
    let mut q = c.prepare(&format!("{SELECT} ORDER BY s.created_at DESC,s.id")).map_err(|e|e.to_string())?;
    let rows = q.query_map([], row).map_err(|e|e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}

// The recurring dashboard snapshot must not carry document bodies.
pub(super) fn summaries(c: &Connection) -> Result<Vec<ResourceSkill>, String> {
    let mut q = c.prepare("SELECT s.id,s.name,'',s.created_at,a.profile,coalesce(v.revision,1)
        FROM resource_skills s LEFT JOIN armory_recall a ON a.skill_id=s.id LEFT JOIN armory_revisions v ON v.skill_id=s.id
        ORDER BY s.created_at DESC,s.id").map_err(|e|e.to_string())?;
    let rows = q.query_map([], row).map_err(|e|e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}

#[tauri::command]
pub fn resource_skill(db: State<Db>, id: String) -> Result<ResourceSkill, String> {
    let c = db.0.lock().map_err(|e|e.to_string())?;
    one_skill(&c,&id)
}

#[tauri::command]
pub fn resource_skill_index(db: State<Db>) -> Result<Vec<(String,String)>,String> {
    let c = db.0.lock().map_err(|e|e.to_string())?;
    Ok(summaries(&c)?.into_iter().filter(|s|!s.profile.as_ref()
        .is_some_and(|p|p.kind==super::armory_recall::Kind::Program))
        .map(|s|(s.id,s.name)).collect())
}

// Byte sizes only narrow the read. The reviewed SHA-256 pins still decide
// eligibility, and are checked again at consumption. SQLite's octet_length
// reads the TEXT length from the record header without loading large bodies.
// daisyUI has two external pins without bundled fixtures, so a request for it
// needs the complete unprofiled set. No other task needs that scan.
pub(super) fn pinned_candidates(c: &Connection, include_external: bool) -> Result<Vec<ResourceSkill>,String> {
    let sql = format!("{SELECT} WHERE a.skill_id IS NULL AND v.skill_id IS NULL AND
        (?1 OR octet_length(s.instructions) IN (?2,?3,?4,?5)) ORDER BY s.created_at DESC,s.id");
    let mut q = c.prepare_cached(&sql).map_err(|e|e.to_string())?;
    let rows = q.query_map(params![
        include_external,
        87253, 75202, 69334, 69904, // pinned by the fixture coverage test
    ], row).map_err(|e|e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}

pub(super) fn one_skill(c: &Connection, id: &str) -> Result<ResourceSkill, String> {
    c.query_row(&format!("{SELECT} WHERE s.id=?1"), [id], row)
        .map_err(|_|"The saved skill is no longer available.".to_string())
}

#[tauri::command]
pub fn resource_skills(db: State<Db>) -> Result<Vec<ResourceSkill>,String> {
    let c = db.0.lock().map_err(|e|e.to_string())?;
    read_skills(&c)
}

fn write_profile(c: &Connection, id: &str, profile: &Profile) -> Result<(), String> {
    profile.validate()?;
    let raw = serde_json::to_string(profile).map_err(|e|e.to_string())?;
    c.execute("INSERT INTO armory_recall(skill_id,profile) VALUES(?1,?2)
        ON CONFLICT(skill_id) DO UPDATE SET profile=excluded.profile", params![id, raw])
        .map_err(|e|e.to_string())?;
    Ok(())
}

// The operator can change the text, never the identity or kind. Keep just
// the immediate predecessor for a reviewed undo. An undo is a new revision.
pub(super) fn replace_text(c:&Connection,expected:&ResourceSkill,text:&str)->Result<ResourceSkill,String>{
    if text.trim().is_empty() || text.len()>MAX_SKILL_INSTRUCTION_BYTES {
        return Err("Use nonempty text up to 128 KiB.".into());
    }
    let tx=c.unchecked_transaction().map_err(|e|e.to_string())?;
    let mut saved=one_skill(&tx,&expected.id)?;
    if saved.revision!=expected.revision || saved.instructions!=expected.instructions ||
        saved.name!=expected.name || saved.profile!=expected.profile {
        return Err("This entry changed. Reopen it and review the current text.".into());
    }
    if saved.instructions==text{return Err("The text is unchanged.".into())}
    saved.revision=saved.revision.checked_add(1).ok_or("Revision limit reached.")?;
    tx.execute("INSERT INTO armory_revisions(skill_id,revision,previous_text) VALUES (?1,?2,?3)
        ON CONFLICT(skill_id) DO UPDATE SET revision=excluded.revision,previous_text=excluded.previous_text",
        params![saved.id,saved.revision,saved.instructions]).map_err(|e|e.to_string())?;
    tx.execute("UPDATE resource_skills SET instructions=?2 WHERE id=?1",params![saved.id,text])
        .map_err(|e|e.to_string())?;
    if let Some(profile)=&mut saved.profile{
        profile.enabled=false;
        write_profile(&tx,&saved.id,profile)?;
    }
    tx.commit().map_err(|e|e.to_string())?;
    saved.instructions=text.to_owned();
    Ok(saved)
}

pub(super) fn previous_text(c:&Connection,id:&str,revision:i64)->Result<String,String>{
    c.query_row("SELECT previous_text FROM armory_revisions WHERE skill_id=?1 AND revision=?2",
        params![id,revision],|r|r.get(0))
        .map_err(|_|"Previous text unavailable. Reopen the entry to check the latest revision.".into())
}

#[tauri::command]
pub fn revise_resource_skill(db:State<Db>,expected:ResourceSkill,text:String)->Result<ResourceSkill,String>{
    let c=db.0.lock().map_err(|e|e.to_string())?;
    replace_text(&c,&expected,&text)
}

#[tauri::command]
pub fn previous_resource_skill_text(db:State<Db>,id:String,revision:i64)->Result<String,String>{
    let c=db.0.lock().map_err(|e|e.to_string())?;
    previous_text(&c,&id,revision)
}

fn revise_profile(c: &Connection, id: &str, revision:i64, expected: Option<&Profile>, next: &Profile) -> Result<(), String> {
    let tx = c.unchecked_transaction().map_err(|e|e.to_string())?;
    let current=one_skill(&tx,id)?;
    if current.revision!=revision || current.profile.as_ref() != expected {
        return Err("Another edit changed these examples. Reopen the skill before saving.".into());
    }
    write_profile(&tx, id, next)?;
    tx.commit().map_err(|e|e.to_string())
}

#[tauri::command]
pub fn set_resource_skill_profile(db: State<Db>, id: String, revision: Option<i64>, expected: Option<Profile>, profile: Profile) -> Result<(), String> {
    let c = db.0.lock().map_err(|e|e.to_string())?;
    revise_profile(&c, &id, revision.unwrap_or(1), expected.as_ref(), &profile)
}

#[cfg(test)]
fn insert_skill(c: &Connection, name: String, instructions: String) -> Result<ResourceSkill,String> {
    save_skill(c, name, instructions, None)
}

fn save_skill(c: &Connection, name: String, instructions: String, profile: Option<Profile>) -> Result<ResourceSkill,String> {
    if name.trim().is_empty() || name.len()>160 || instructions.trim().is_empty() || instructions.len()>MAX_SKILL_INSTRUCTION_BYTES {
        return Err("Provide a name (up to 160 UTF-8 bytes) and instructions (up to 128 KiB / 131,072 UTF-8 bytes).".into())
    }
    let tx = c.unchecked_transaction().map_err(|e|e.to_string())?;
    let count:i64 = tx.query_row("SELECT count(*) FROM resource_skills",[],|r|r.get(0)).map_err(|e|e.to_string())?;
    if count>=100 { return Err("The resource skill library is limited to 100 entries.".into()) }
    let mut bytes=[0u8;16];
    getrandom::getrandom(&mut bytes).map_err(|_|"Randomness unavailable")?;
    let s = ResourceSkill {
        id: format!("resource-skill-{}",bytes.iter().map(|b|format!("{b:02x}")).collect::<String>()),
        revision:1, name: name.trim().into(), instructions, profile, created_at: chrono::Utc::now().to_rfc3339(),
    };
    tx.execute("INSERT INTO resource_skills(id,name,instructions,created_at) VALUES(?1,?2,?3,?4)",
        params![s.id,s.name,s.instructions,s.created_at]).map_err(|_|"A skill with that name already exists, or the library could not be written.".to_string())?;
    if let Some(p) = &s.profile { write_profile(&tx, &s.id, p)?; }
    tx.commit().map_err(|e|e.to_string())?;
    Ok(s)
}

#[tauri::command]
pub fn add_resource_skill(db: State<Db>, name: String, instructions: String, profile: Option<Profile>) -> Result<ResourceSkill,String> {
    let c = db.0.lock().map_err(|e|e.to_string())?;
    save_skill(&c, name, instructions, profile)
}
#[cfg(test)] mod tests {
 #[test]
 fn enrollment_is_atomic_editable_and_optional() {
     let c = Connection::open_in_memory().unwrap();
     c.execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();
     let profile = Profile {
         kind: super::super::armory_recall::Kind::Guidance,
         source: "local".into(),
         examples: "make 3D videos".into(),
         enabled: true, output: None, except:String::new(),
     };
     let mut invalid = profile.clone();
     invalid.examples.clear();
     assert!(save_skill(&c, "Test".into(), "Body".into(), Some(invalid)).is_err());
     assert!(read_skills(&c).unwrap().is_empty());
     let saved = save_skill(&c, "Test".into(), "Body".into(), Some(profile.clone())).unwrap();
     let old = insert_skill(&c, "Old".into(), "Review only".into()).unwrap();
     assert!(old.profile.is_none());
     let found = read_skills(&c).unwrap().into_iter().find(|s|s.id == saved.id).unwrap();
     assert_eq!(found.profile, Some(profile.clone()));
     assert_eq!(found.instructions, "Body");
     let mut changed = profile.clone();
     changed.enabled = false;
     assert!(revise_profile(&c, "missing", 1, None, &changed).is_err());
     assert!(revise_profile(&c, &saved.id, 1, None, &changed).is_err());
     revise_profile(&c, &saved.id, 1, Some(&profile), &changed).unwrap();
     assert!(revise_profile(&c, &saved.id, 1, Some(&profile), &profile).is_err());
     assert_eq!(one_skill(&c, &saved.id).unwrap().profile, Some(changed));
     revise_profile(&c, &old.id, 1, None, &profile).unwrap();
     assert_eq!(one_skill(&c, &old.id).unwrap().profile, Some(profile));
 }
 #[test] fn full_skill_and_utf8_boundaries_round_trip_without_trimming(){
  use sha2::{Digest,Sha256};
  let c=Connection::open_in_memory().unwrap();c.execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();
  let original=include_str!("../../../scripts/fixtures/taste-skill-v2.txt");
  assert_eq!(original.len(),87253);
  assert_eq!(format!("{:x}",Sha256::digest(original.as_bytes())),"aa194351b246b8b4799099d4ed7b033d29eab6e6e3d58d8d2172978be7b3ec89");
  for (name,text) in [("Full Taste",original.to_string()),("Whitespace"," \r\nFull text stays intact.\r\n\t".to_string()),("Below limit","a".repeat(MAX_SKILL_INSTRUCTION_BYTES-1)),("At limit","a".repeat(MAX_SKILL_INSTRUCTION_BYTES)),("Unicode limit","🙂".repeat(MAX_SKILL_INSTRUCTION_BYTES/4))]{
   let s=insert_skill(&c,name.into(),text.clone()).unwrap();
   let saved=read_skills(&c).unwrap().into_iter().find(|r|r.id==s.id).unwrap();
   assert_eq!(saved.instructions.as_bytes(),text.as_bytes());
   let json=serde_json::to_string(&saved).unwrap();
   assert_eq!(serde_json::from_str::<ResourceSkill>(&json).unwrap().instructions,text);
  }
  for text in ["a".repeat(MAX_SKILL_INSTRUCTION_BYTES+1),format!("{}a","🙂".repeat(MAX_SKILL_INSTRUCTION_BYTES/4))," \r\n\t".to_string()]{
   assert!(insert_skill(&c,"Rejected".into(),text).is_err());
  }
  assert_eq!(read_skills(&c).unwrap().len(),5);
  assert!(insert_skill(&c,"é".repeat(81),"valid".into()).is_err());
 }

 use super::*;
 #[test] fn skills_persist_and_duplicate_names_are_rejected(){let c=Connection::open_in_memory().unwrap();c.execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();let s=insert_skill(&c,"Extract decisions".into(),"Find decisions and evidence.".into()).unwrap();assert_eq!(read_skills(&c).unwrap()[0].id,s.id);assert!(insert_skill(&c,"extract DECISIONS".into(),"Different".into()).is_err());}
 #[test] fn no_empty_or_oversize_skill(){let c=Connection::open_in_memory().unwrap();c.execute_batch(crate::commands::migrations::TEST_SCHEMA).unwrap();assert!(insert_skill(&c," ".into(),"a".into()).is_err());assert!(insert_skill(&c,"x".into(),"a".repeat(MAX_SKILL_INSTRUCTION_BYTES+1)).is_err());}
}
