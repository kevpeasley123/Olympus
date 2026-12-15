//! Match an operator's examples locally. Never inspect imported instructions for triggers.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Guidance,
    Program,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Output {
    Scene,
    Table,
}

impl Output {
    pub fn contract(self) -> &'static str {
        match self {
            Self::Scene => include_str!("formats/scene.txt"),
            Self::Table => include_str!("formats/table.txt"),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Profile {
    pub kind: Kind,
    pub source: String,
    pub examples: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub except: String,
    pub enabled: bool,
    #[serde(default,skip_serializing_if = "Option::is_none")]
    pub output: Option<Output>,
}

// Normalize only a small set of common variants. Avoid guessing semantic intent
// from a document's claims about when it should be invoked.
fn normalized(text: &str) -> String {
    let mut lower=text.to_lowercase();
    if lower.contains('-'){
        lower=lower.replace("3-d","3d").replace("three-dimensional","3d");
    }
    if lower.contains("three "){
        lower=lower.replace("three dimensional","3d").replace("three dimensions","3d");
    }
    let mut result=String::with_capacity(lower.len());
    for word in lower.split(|c:char|!c.is_alphanumeric()).filter(|s|!s.is_empty()){
        if !result.is_empty(){result.push(' ')}
        result.push_str(word);
    }
    result
}

fn cue(word:&str)->Option<&str>{
    Some(match word {
        "" => return None,
        "a" | "an" | "the" | "make" | "making" | "into" | "create" | "build" | "turn" | "convert" | "produce"
        | "from" | "how" | "of" | "or" | "to" | "with" | "and" | "for" | "on" | "in"
        | "use" | "using" | "it" | "my" | "me" | "this" | "that" | "i" | "you" | "please"
        | "can" | "could" | "is" | "are" | "help" | "when" | "want" | "need" => return None,
        "animate" | "animating" | "animations" | "animated" => "animation",
        "videos" | "movie" | "movies" => "video",
        "explanation" | "explaining" | "explainer" | "explanations" => "explain",
        "diagrams" => "diagram",
        "charts" => "chart",
        "expense" => "expenses",
        "spreadsheet" | "spreadsheets" | "tables" | "csv" => "table",
        "comparing" | "comparison" => "compare",
        "show" | "works" => return None,
        "slides" | "deck" | "presentation" | "presentations" => "slide",
        "transcripts" => "transcript",
        "recap" | "summary" | "summaries" | "summarise" | "summarizing" => "summarize",
        "meetings" => "meeting",
        "notes" => "note",
        "images" => "image",
        "reports" => "report",
        other => other,
    })
}

fn terms(normal:&str)->std::collections::BTreeSet<&str>{
    let mut words:std::collections::BTreeSet<_>=normal.split(' ').filter_map(cue).collect();
    // Semantic aliases are confined to example scoring. The operator can
    // have different guides or exclusion phrases for these two names.
    if words.contains("matrix")&&words.contains("decision")&&normal.contains("decision matrix") {
        words.remove("matrix");words.insert("table");
    }
    words
}

// The object of a request can be an existing artifact. A guide for making
// slides should not interrupt someone trying to find them. Compare clear
// actions only. Ambiguous prompts still need distinctive example terms.
#[derive(Clone,Copy,PartialEq)]
enum Action<'a> { Create, Find, Read, Compare, Check, Summarize, Send, Specific(&'a str) }

fn action(normal:&str)->Option<Action<'_>>{
    let mut words=normal.split(' ').take(8).peekable();
    while let Some(word)=words.next(){
        if word=="look"&&words.peek()==Some(&"up"){return Some(Action::Find)}
        return Some(match word{
            "create"|"make"|"produce"|"generate"|"build"|"animate"|"turn"|"convert"|
            "write"|"draft"|"draw"|"design"|"render"|"prepare"=>Action::Create,
            "find"|"where"|"locate"|"lost"|"retrieve"|"search"=>Action::Find,
            "read"|"play"|"open"|"watch"|"showed"|"view"=>Action::Read,
            "compare"|"difference"|"differences"=>Action::Compare,
            "check"|"review"|"proofread"|"validate"|"inspect"|"verify"=>Action::Check,
            "summarize"|"summarise"|"recap"|"summary"|"summaries"=>Action::Summarize,
            "email"|"send"|"post"|"publish"|"share"=>Action::Send,
            "what"|"describe"|"watched"|"installed"|"install"|"uninstall"|"import"|
            "download"|"delete"|"remove"|"rename"|"size"|"cost"|"price"=>Action::Specific(word),
            _=>continue,
        });
    }
    None
}

pub struct Task<'a> {
    action:Option<Action<'a>>,
    phrase: String,
    full: String,
    literal_words:Option<std::collections::BTreeSet<&'a str>>,
    words: std::collections::BTreeSet<&'a str>,
}

impl<'a> Task<'a> {
    pub fn new(input:&'a RequestText) -> Self {
        let normal=input.request.as_deref().unwrap_or(&input.full);
        // "Make a video without narration" is positive for video. Stop at
        // the exclusion so a request to skip the video cannot trigger it.
        let phrase = format!(" {normal} ");
        let excluded = [" skip ", " without ", " don t ", " dont ", " not ", " never ",
            " avoid ", " no ", " instead of ", " rather than ", " excluding "]
            .iter().filter_map(|s|phrase.find(s)).min();
        let request = if [" not needed ", " not necessary ", " isn t needed ", " isn t necessary "]
            .iter().any(|s|phrase.contains(s)) { "" }
            else if let Some(end)=excluded { &normal[..end.saturating_sub(1)] }
            else { normal };
        // "I would rather have a note than a video" excludes the second
        // option even though the negation isn't a single phrase.
        let request=if request.contains("rather ") {
            request.split_once(" than ").map(|(first,_)|first).unwrap_or(request)
        }else{request};
        let literal_words=(input.full.len()>1024).then(||input.full.split(' ').collect());
        let full=if input.request.is_some(){format!(" {} ",input.full)}else{phrase};
        Self { full, action:action(request), literal_words, phrase:format!(" {request} "), words:terms(request) }
    }

    // A long paste can otherwise be scanned for each name and exclusion.
    // Use the original spellings only to rule out impossible phrases. Still
    // verify word order, boundaries and any negation against the exact text.
    fn contains(&self,haystack:&str,needle:&str)->bool {
        if needle.is_empty(){return false;}
        if let Some(index)=&self.literal_words {
            if needle.split(' ').any(|word|!index.contains(word)){return false;}
        }
        haystack.contains(&format!(" {needle} "))
    }
}

pub(super) fn named(task:&Task<'_>,name:&str)->Option<String>{
    let name=normalized(name);
    if !name.is_empty() && (task.contains(&task.phrase,&format!("use {name}"))
        || task.phrase.trim()==name || (name.contains(' ')&&task.phrase.starts_with(&format!(" {name} ")))) {
        Some(name)
    } else {None}
}

impl Profile {
    pub fn excludes(&self, task:&Task<'_>) -> bool {
        self.except.lines().any(|line|task.contains(&task.full,&normalized(line)))
    }

    pub fn score(&self, name: &str, task: &Task<'_>) -> Option<(usize, String)> {
        if !self.enabled || task.phrase.trim().is_empty() { return None; }
        // Exceptions describe the operator's own wording, including text
        // after a negation. They never scan attachments or a skill's body.
        if self.excludes(task) {
            return None;
        }
        if self::named(task,name).is_some() {
            return Some((1000, "You named this entry in your request.".into()));
        }
        self.examples.lines().filter_map(|example| {
            let normal = normalized(example);
            let expected=action(&normal);
            let cues=terms(&normal);
            if task.action!=expected {
                // A bare output ("3D video please") can ask for creation.
                // It shouldn't also offer every guide for finding, checking
                // or sending an existing video.
                match (task.action,expected) {
                    (None,Some(Action::Create)) => {
                        // An existing artifact can be background for a different
                        // request. Leave ambiguous references out of creation.
                        if task.words.iter().any(|w|matches!(*w,"already"|"emailed"|"sent"|"received"|"previously"))
                            || task.phrase.starts_with(" explain ") && !task.words.contains("video") && !task.words.contains("animation")
                        { return None; }
                    },
                    (Some(Action::Create),None)=>(),
                    (Some(Action::Create),Some(Action::Compare)) if task.words.contains("compare")=>(),
                    (Some(Action::Create),Some(Action::Summarize)) if task.words.contains("summarize")=>(),
                    (Some(Action::Summarize),_) if cues.contains("summarize")=>(),
                    _=>return None,
                }
            }
            let mut overlap = cues.intersection(&task.words).count();
            if cues.len() == 1 && task.phrase.trim() == normal {
                return Some((100, format!("Matches your example “{}”", example.trim())));
            }
            // A shared subject without the requested output is a weak match.
            // Keep the vocabulary small. Ambiguity should cost a missed hint,
            // never an implicit change of tools or assistant behavior.
            for outcome in ["summarize", "diagram", "slide", "chart", "report", "table"] {
                if cues.contains(outcome) && !task.words.contains(outcome) { return None; }
            }
            let dimensional = cues.contains("2d") || cues.contains("3d");
            for dimension in ["2d","3d"] {
                if cues.contains(dimension) && !task.words.contains(dimension) { return None; }
            }
            if cues.contains("video") && !task.words.contains("video") {
                if !dimensional || !(task.words.contains("animation") || task.contains(&task.phrase,"explainer")) { return None; }
                overlap+=1;
            }
            if dimensional && task.words.contains("2d") && task.words.contains("3d")
                && !task.contains(&task.phrase,&normal) { return None; }
            if overlap < 2 || overlap * 3 < cues.len() * 2 { return None; }
            Some((100 * overlap / cues.len() + overlap, format!("Matches your example “{}”", example.trim())))
        }).max_by_key(|(score, _)| *score)
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.kind == Kind::Program && (self.output.is_some() || self.source.trim().is_empty()) {
            return Err("Program references need a source and can only share notes for planning.".into());
        }
        if self.source.len() > 1024 || self.source.chars().any(char::is_control) {
            return Err("Use a single-line source up to 1,024 bytes.".into());
        }
        if self.except.len()>1600 || self.except.lines().count()>6 ||
            self.except.lines().any(|line|line.len()>320 || normalized(line).is_empty() || line.chars().any(char::is_control)) {
            return Err("Use up to six short phrases to skip, one per line.".into());
        }
        if self.examples.len() > 1600 || self.examples.lines().count() > 6 ||
            self.examples.trim().is_empty() || self.examples.lines().any(|line| {
                line.len() > 320 || !normalized(line).split(' ').any(|word|cue(word).is_some())
            }) {
            return Err("Give one to six short example tasks, one per line, with specific words to match.".into());
        }
        Ok(())
    }
}

pub struct RequestText { full:String, request:Option<String> }

pub fn normalize_task(task:&str)->RequestText {
    let full=normalized(task);
    // Keep the full wording for operator exclusions, but don't use examples
    // quoted in pasted source text as positive cues.
    let boundary=[":\n",":\r\n","\n> ","\n```","\n~~~"].iter().filter_map(|s|task.find(s)).min().unwrap_or(task.len());
    let head=&task[..boundary];
    let mut request=(head.len()!=task.len()).then(||normalized(head));
    if full.contains("don t ")||full.contains("no ")||full.contains("not "){
        if let Some((before,after))=head.trim_end_matches(['.','!','?',' ']).rsplit_once(['.','!','?']){
            let start=normalized(before);
            let last=normalized(after);
            if (start.starts_with("i don t ")||start.starts_with("no ")||start.starts_with("not "))
                && action(last.split(' ').next().unwrap_or(""))==Some(Action::Create){
                request=Some(last);
            }
        }
    }
    RequestText {full,request}
}

#[cfg(test)]
impl Profile {
    fn matches(&self, name: &str, task: &str) -> Option<(usize, String)> {
        self.score(name, &Task::new(&normalize_task(task)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video() -> Profile {
        Profile {
            kind: Kind::Guidance,
            source: "A local skill file".into(),
            examples: "Turn an explanation into a 3D video\nAnimate a technical diagram".into(),
            enabled: true, output: None, except:String::new(),
        }
    }

    #[test]
    fn recognizes_rephrased_tasks_and_explicit_names() {
        let profile = video();
        for task in [
            "Make a 3-D video explaining how gravity works",
            "Could you turn this explanation into a 3d animation?",
            "Animate this technical diagram of a bridge",
            "Use Scene Smith to illustrate this",
        ] {
            assert!(profile.matches("Scene Smith", task).is_some(), "{task}");
        }
        assert!(profile.matches("映像作成", "Use 映像作成").is_some());
    }

    #[test]
    fn rejects_incidental_words_negation_and_disabled_profiles() {
        let mut profile = video();
        for task in [
            "Write an explanation for the README",
            "Can I use 3D printing for a new part?",
            "Watch this video",
            "Give me a technical explanation",
            "Skip the 3d video, write prose",
            "Do not use Scene Smith",
            "How much space do my scene smithies use?",
            "Summarize this explanation of a video game",
        ] {
            assert!(profile.matches("Scene Smith", task).is_none(), "{task}");
        }
        profile.enabled = false;
        assert!(profile.matches("Scene Smith", "Use Scene Smith to make a 3D video").is_none());
    }

    #[test]
    fn outcome_not_just_shared_topic_decides_a_match() {
        let examples = [
            ("Turn an explanation into a 3D video", vec![
                "Make a 3D animation of an eclipse",
                "Give me a three-dimensional explainer video without music",
                "Animate this in 3D",
                "Can you make a 3D video? No voiceover please.",
            ],vec![
                "Explain how a 3D printer works",
                "Explain the difference between 2D video and 3D printing",
                "I don't want a 3D video. Write it up.",
                "3D video is not needed.",
            ]),
            ("Summarize meeting transcripts",vec![
                "Here is a meeting transcript. Can you summarize it?",
                "Give me a recap of our meeting",
            ],vec!["Transcribe the meeting","List the dates of my meetings"]),
            ("Convert meeting notes to slides",vec![
                "Make slides out of these notes from the meeting",
                "Make a presentation from my meeting notes",
            ],vec!["Summarize the meeting notes","Find these notes"]),
            ("Draw a technical diagram",vec!["Make technical diagrams"],vec!["Write a technical report"]),
        ];
        for (example,positive,negative) in examples {
            let mut p=video();
            p.examples=example.into();
            for query in positive { assert!(p.matches("Tool",query).is_some(),"miss: {query}"); }
            for query in negative { assert!(p.matches("Tool",query).is_none(),"false positive: {query}"); }
        }
    }

    #[test]
    fn local_exceptions_override_a_match_on_whole_phrases() {
        let mut profile=video();
        profile.except="file size\ncompression".into();
        assert!(profile.validate().is_ok());
        for task in [
            "Compare the file-size of a 3D video",
            "Use Scene Smith for COMPRESSION",
            "Make a 3D animation without compression",
        ] {
            assert!(profile.matches("Scene Smith",task).is_none(),"{task}");
        }
        assert!(profile.matches("Scene Smith","Make a 3D video about decompression").is_some());
        assert!(profile.matches("Scene Smith","Make a 3D video about the file block size").is_some());
        for bad in ["---","a\n\nb","a\nb\nc\nd\ne\nf\ng","a\tb",&"💡".repeat(100)] {
            profile.except=bad.into();
            assert!(profile.validate().is_err(),"{bad}");
        }
    }

    // Synthetic requests. The expected result is whether an interruption to offer
    // a guide is worthwhile, not whether a model could use it in some other way.
    #[test]
    fn ordinary_requests_distinguish_the_task_from_its_subject(){
        let suites:&[(&str,&str,&[&str],&[&str])]=&[
          ("Scene Smith","Turn an explanation into a 3D video",&[
            "Make a short 3D animation about tides",
            "Can you show me an orbit in a 3-D video?",
            "Create a three dimensional video of it",
            "Make this a 3D explainer",
            "I'd like to animate it in three dimensions",
            "Make a 3D movie about these changes without music",
            "3D video please",
            "I don't need narration. Make a 3D video of the process.",
            "Use Scene Smith for this",
            "A 3D animation would make this easier to understand",
          ],&[
            "Find my 3D video from last week",
            "Where did I save the 3D video?",
            "What is a 3D video?",
            "Is Scene Smith installed?",
            "Describe the 3D video I sent you",
            "Compare 3D video tools",
            "A 3D video isn't necessary",
            "I watched a 3D animation today",
            "Tell me about Scene Smith",
            "Skip Scene Smith and write this as an article",
            "Give me the file size of that 3D video",
            "How do I uninstall Scene Smith?",
            "Don't create a 3D video for this",
            "Explain this 3D printing technique",
            "Summarize this email:\n> Make a 3D video",
            "Proofread the following:\n\nMake a 3D video about a train.",
          ]),
          ("Board deck","Turn meeting notes into slides",&[
            "Make slides from my notes about the team meeting",
            "Use these meeting notes for a presentation",
            "Turn the notes into a slide deck",
            "Make me a deck from the meeting notes",
          ],&[
            "Find the slides and notes for the meeting",
            "What did the meeting slides say?",
            "Summarize the meeting notes",
            "I lost the meeting slides",
            "Email the slides to the meeting host",
            "Please skip the slides",
          ]),
          ("Recap notes","Summarize meeting transcripts",&[
            "Give me a recap of our meeting",
            "Summarize this transcript",
            "I'd like a summary of the meeting transcript",
            "Summarise our meetings",
          ],&[
            "Find the last meeting summary",
            "Can you transcribe this meeting?",
            "Where's that transcript summary?",
            "Read my meeting summary aloud",
            "Don't summarize this transcript",
          ]),
          ("Table helper","Turn expenses into a CSV table",&[
            "Create a CSV of these expenses",
            "Make a table of my expenses",
            "Convert these expenses to a spreadsheet",
          ],&[
            "What did I spend on travel?",
            "Where's the CSV table of expenses?",
            "Summarize the expense table",
            "Import my expenses CSV",
            "Please check the expenses CSV for errors",
          ]),
        ];
        let mut misses=Vec::new();
        let mut extra=Vec::new();
        for &(name,example,yes,no) in suites{
            let mut p=video();p.examples=example.into();
            for text in yes{if p.matches(name,text).is_none(){misses.push(*text)}}
            for text in no{if p.matches(name,text).is_some(){extra.push(*text)}}
        }
        assert!(misses.is_empty()&&extra.is_empty(),"missed {misses:?}\nunwanted {extra:?}");
    }

    #[test]
    fn semantic_aliases_do_not_rewrite_names_or_exclusions(){
        let mut p=video();
        assert!(p.matches("Decision Matrix","Use Decision Table").is_none());
        assert!(p.matches("Decision Matrix","Use Decision Matrix").is_some());
        p.examples="Build a decision table".into();
        p.except="decision table".into();
        assert!(p.matches("Options","Prepare a decision matrix for us").is_some());
        assert!(p.matches("Options","Prepare a decision table for us").is_none());
        let p=video();
        assert!(p.matches("Scene Smith","I'd love a 3D video of yesterday's workshop").is_some());
        assert!(p.matches("Scene Smith","I already have a 3D video for this").is_none());
        assert!(p.matches("Scene Smith","I received a 3D video just now").is_none());
    }

    #[test]
    fn long_requests_keep_literal_phrase_boundaries() {
        let mut profile=video();
        profile.except="price per video\nreserved for scripts".into();
        for repeat in [0,30,1200] {
            let prefix="Notes about a planet. ".repeat(repeat);
            for (suffix,expected) in [
                ("Make a 3D animation.",true),
                ("Use Scene Smith",true),
                ("Scene Smithies",false),
                ("Use Scene Smith for price-per-video",false),
                ("Make a 3-D video, reserved for scripts.",false),
                ("Use Scene Smith for scripts with a reserved date.",true),
                ("Use Scene Smith for price per videos",true),
                ("No animation. Use Scene Smith.",false),
            ] {
                assert_eq!(profile.matches("Scene Smith",&format!("{prefix}{suffix}")).is_some(),expected,"{suffix}");
            }
        }
        assert_eq!(normalized("  A  b! c_\r\n---  3-D. /日本語! "),"a b c 3d 日本語");
    }

    #[test]
    fn bounded_input_and_sensible_cues() {
        let mut profile = video();
        assert!(profile.validate().is_ok());
        for bad in ["", "   ", "make it", "a", &"word ".repeat(501), &"draw charts\n".repeat(10)] {
            profile.examples = bad.into();
            assert!(profile.validate().is_err(), "{bad}");
        }
        profile.examples = "make videos".into();
        profile.source = "x".repeat(1100);
        assert!(profile.validate().is_err());
    }
}
