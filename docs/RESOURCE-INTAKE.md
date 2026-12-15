# Resource intake and constellation plan

## Implemented locally

The Armory now has Add resource and Add skill entry points. Resource intake accepts pasted text or operator-selected Markdown, text and text-bearing PDFs on desktop. Browser preview supports Markdown and text. An explicit Build local outline action selects source passages without making model requests. Review the excerpts, attach reusable guidance, add notes, then save an unevaluated resource to the existing research library. Original source and guidance snapshots remain in the artifact; uploaded desktop originals are retained through the existing attachment path. Existing vault-write approval and Git logging remain authoritative.

Add skill stores named review instructions in SQLite and exposes them in the Armory and resource picker. These are instruction documents, not executable plugin installations. Imported instructions do not receive tool authority. Current limits: 100 custom skills, 160-byte names, 128 KiB (131,072 UTF-8 bytes) instructions; extracted resource text is limited to 180 KB. PDFs requiring OCR and DOCX are not supported. Drafts survive navigation during the app session, not a restart. Browser preview storage is separate from native desktop data. Skill instructions preserve the complete submitted text, including leading/trailing whitespace and line endings; whitespace-only input is rejected. The 128 KiB bound accommodates complete instruction documents such as the 87,253-byte Taste Skill while retaining a finite per-entry limit. The 100-entry cap remains, so a fully populated library holds at most 12.5 MiB of current instruction text plus at most as much for the optional previous copies and separate metadata; browser storage quotas may reject saves before that. The optional chat examples use the additive schema in [Schema migrations](SCHEMA-MIGRATIONS.md). Larger stored documents remain untrusted, non-executable guidance; this does not add automatic prompt injection, analysis, tools or network calls.

The Plugins cluster derives one keyboard-accessible star per actual plugin adapter. Its count is not hard-coded. Plugins share a cool-blue orbital motion; unavailable adapters are dimmer. Selecting a star opens its actual Armory detail. Motion pauses on hover/focus and obeys reduced-motion settings. Existing decorative stars do not imply installed capabilities.

## Pending explicit approval

Semantic AI digestion is not implemented. Automatic approval review blocked sending arbitrary imported content and skill instructions to the configured OpenAI API without specific user authorization. The local outline is explicitly labeled extractive, not an AI summary or verified claims. Selected skill guidance is saved for review; the local extractor does not interpret it.

If approved, add an explicit Analyze with Sol action showing the selected source and guidance that will be transmitted. Use the existing backend model routing, structured response validation and usage records. Return a summary, source-linked insights, questions and limitations for review before saving. Preserve the source separately and mark generated conclusions unevaluated. Importing alone must never send data.

## Later expansion

After the plugin cluster proves useful, map other Armory types into distinct regions with real counts, availability and accessible inspection. Avoid duplicating every decorative particle as a fake capability. Executable skill packages need a separate installation contract, versioning and explicit capability grants; the current Add skill flow does not install them.

## Verification

Focused local-outline tests and isolated browser intake/skill/constellation checks cover persistence, exact source excerpts, keyboard inspection and draft retention. Rust tests cover skill storage and duplicate/size validation. Browser fixture verification and native desktop inspection are separate acceptance levels; see the current handoff for results.

## Vault constellation

The Obsidian Memory cluster projects the existing bounded vault graph as small violet stars. Each star shows its note title and folder and opens the note through the backend's existing guarded Obsidian handoff. Scaffolding exclusions and the 120-note graph cap still apply; omitted-note counts are shown. Failed refreshes identify an older snapshot instead of claiming a complete current vault.

Hovering or keyboard-focusing one star subtly brightens the whole corresponding collection and shows its links. The same treatment applies to plugins. Neither collection enlarges its visible stars. Dense vaults use smaller invisible targets to keep neighboring notes individually reachable. Since 0.30.0 the vault cluster circles below Omega on a two-minute tilted orbit and stops while hovered or focused, so each note stays selectable; the plugin group's shared motion also pauses on hover/focus.


## Discovering saved skills in chat

Use Armory → Add resources & skills → Add skill. Import the instruction file or paste the text. Add one to six short examples of requests where it should help. The source field holds a local pointer for the operator. Olympus does not fetch a URL or include this field in the selected guidance. The text you put in the document itself is shared in full on approval, including any links or private data in that document. Do not include credentials.

For example, save a storyboard guide with “Turn an explanation into a 3D video” as an example. Later “Make a 3D video explaining gravity” can surface it. Choose **Program reference** when you found an application. Add a source, notes about inputs and outputs, and an example. These notes support planning. A saved reference cannot install or invoke a renderer. Program notes stay out of the resource review picker.

Open the entry in Skills to inspect the saved text, change examples, or pause suggestions. An old entry without a profile keeps its previous behavior. Without explicit examples only the pinned Taste and daisyUI guides and reviewed [Kinetics patterns](KINETICS-SKILL-DISCOVERY.md) can be offered. An explicit profile replaces pinned matching for that entry. Full-document review applies to that choice.

### What a match means

Standard saved assistant chat checks the operator’s words locally before dispatch. An attachment cannot independently nominate a skill. Names and examples are matched with local word rules. The matcher considers the action, such as making a video or finding a saved one. A longer named entry takes precedence over a shorter prefix, even if the longer match is paused. A paraphrase can miss. No model call is needed for lookup. Temporary chat skips saved skills. Separate slash commands, the brief runner and coding delegation retain their own contracts.

The dialog shows the task, why the entry matched, the destination provider and model, size and source. Expand the saved text to check it. Use one selection, continue without it, or cancel. A program offer shares the notes for planning. Skip and cancel leave the body out of the request. No background job or future turn inherits the decision.

Subscription chat uses the selected Codex or Claude Code route. The separate spending policy still applies to legacy API requests. A review never enables a provider. The backend binds approval to this request, task including attachments, provider, model, skill hash and profile. It checks again before dispatch. Changing or pausing the profile invalidates the offer. Approved text is quoted at user level beside the current evidence and outside its untrusted tags, outside recall truncation. Oversize prompts can fail. Chat context still follows normal settings. Claude’s optional lookup tools are withheld on a guided turn.

### Revise an entry

On desktop, open the entry and choose **Edit instructions** or **Edit program notes**. Edit a draft or replace it with a locally selected document. Compare the proposed and current versions, then choose **Save revision**. Cancel leaves the saved version alone. A concurrent change requires reopening the entry. The name, source field and examples are retained. The source field can be adjusted separately through **Edit suggestions**.

Each revision saves one previous text in the same local database. **Review previous text** shows what would be restored. Restoring makes a new revision. That also replaces the undo copy. This is one step of undo, not an archive or a way to erase private data from storage or backups. Revisions do not alter earlier chat or research snapshots.

Editing or restoring pauses suggestions and invalidates pending reviews. Use **Edit suggestions** to review the examples, exclusions and output before enabling them again. A revised document with no examples is available for local resource review. Pinned library matching applies only to untouched original documents without profiles.

### Find a skill

With a saved entry, open Armory and choose **Find a skill**. Filter the list by name or output, including WebM or CSV. Use the menu to narrow it to saved entries, programs or paused suggestions. Search uses the catalog, without loading guide text, sources or examples. The desktop **Match task** button checks the typed request against enabled examples across the library, independently of that filter. The best matches explain which example matched. No request is sent to a model. Open a result to see its instructions or adjust its suggestions.

Choose **Use in chat** on an enabled guide or **Plan in chat** on a program reference to select it for a single message, even when its examples miss your phrasing. The current draft and attachments stay in place. Remove the selection with the × or switch chats to clear it. Sending an ordinary saved chat request opens review for just that entry. Paused entries, excluded wording and old instruction revisions cannot be used. Built-in commands are separate. Use them without an Armory selection.

### Keep a method from a conversation

Choose **Save to Armory** on an ordinary assistant reply in saved chat. This opens a working copy that can be edited without changing the conversation. Select the passages to keep and choose **Use selected text**, or write reusable instructions in your own words. The name and example requests start empty. Review the instructions for details that should stay private. Only the new entry fields are saved to the Armory. Cancel discards this draft. Temporary chats, streaming text, briefs and replies carrying mail evidence do not offer this shortcut. A saved method follows the same per-request approval rules as an imported guide.

### From a skill file to a local result

For common Markdown skill files, Olympus can read a bounded set of frontmatter fields. **Use file details** copies the proposed name and short examples into empty fields for review. A short description can stand in for an example. Replace broad descriptions with requests you would actually type. Existing operator text is preserved. Unsupported frontmatter stays plain text. A dependency notice is a hint from the document. It does not scan your PC, install scripts or verify an outside application. The full file, including its header, is part of the instructions you review.

Open Add skill and import [Show the mechanism](examples/show-the-mechanism/SKILL.md) or [From options to a decision](examples/decision-table/SKILL.md). **Preview worked example** opens data from that file locally. **Use file details** copies proposed metadata and **Use this format** sets the draft output preference. Neither action saves the guide or requests a model reply. Save the guide, then use **Find a skill** to reopen it and **Use in chat** to try another question.

A guide may end with one section headed `## Worked example` containing just one fenced `olympus-scene` or `olympus-table` block. The same limits apply as in a reply. Appended references cannot supply the example. Preview demonstrates the local renderer. It does not test a live model or verify any claim in the file. Approval shares the full text, including the example.

Once you have a draft, **Add reference** lets you review another file. **Include reference** appends the chosen file name and extracted text to the draft. **Discard reference** leaves the draft unchanged. Links and sibling files are never opened automatically. Review the combined text before saving. The file name is part of that text, unlike the separate source field. The combined document must fit the same 128 KiB limit.

Open a saved entry and use **Try a request** in the desktop app. This runs the local example matcher without creating a proposal, launching chat or retaining the sample request. It checks entries with examples. The separate pinned libraries have their own rules.

If a suggestion is wrong, **Exclude wording** opens a draft with the tested text. Shorten that to a phrase you want to skip. **Add as example** starts a draft for a missed suggestion. Only **Save changes** stores this feedback. Skipping an offer in chat makes no change. Each field accepts up to six lines. Exclusions take precedence over examples and naming an entry. They match contiguous whole words after the same punctuation, case and 3D spelling normalization used for tasks. They apply to your own request, including negative clauses. They do not search attachments, suppress other entries or become part of the shared guide.

Choose an optional **Preferred output** for a guide with examples. The model is asked to supply data alongside its reply. It can decline, omit data or return invalid data. The application checks the shape and bounds of data, not factual accuracy. A reply can offer a preview only when it ends in one complete, recognized fenced block. The original text stays inspectable. No preview, rendering or saving starts on receiving a message. **Try example** opens local sample data without making a model request.

- **3D explainer** accepts the `olympus-scene` data format in [the scene contract](../src-tauri/src/commands/formats/scene.txt). Use it for short diagrams with moving shapes and captions. Press Play or scrub to inspect the scene. Prepare video encodes an in-memory silent 1280 × 720 WebM at 24 frames per second. You can cancel. The local renderer needs WebGL 2 and export needs a VP8 encoder. It cannot run a renderer mentioned by an imported guide.
- **Data table** accepts the `olympus-table` data format in [the table contract](../src-tauri/src/commands/formats/table.txt). Review the cells before choosing Save CSV. Export quotes cells, protects formula-like strings and retains numbers as numbers in the preview.

Desktop export asks for a new file outside the vault with the correct extension. An existing file cannot be replaced. A browser preview uses browser downloads. The output choices and instructions stay local until a specific chat request is approved. This does not turn a third-party program reference into a connected tool.

### Local verification

Run `node scripts/test-armory-recall.mjs`, `node scripts/test-skill-file.mjs`, `node scripts/test-armory-outputs.mjs`, `node scripts/test-armory-refresh.mjs` and `node scripts/test-resource-intake.mjs` for synthetic client checks. With a local Vite server running, pass its origin to `node scripts/test-armory-guides-browser.mjs`, `node scripts/test-armory-finder-browser.mjs`, `node scripts/test-armory-teach-browser.mjs` and `node scripts/test-armory-recall-browser.mjs`. That browser check writes synthetic preview bytes under `output/armory-recall`. Run `cargo test --lib --manifest-path src-tauri/Cargo.toml armory_export -- --include-ignored` afterward to exercise the desktop validators with those bytes. Pass the same origin to `node scripts/test-armory-movie-browser.mjs` to check video decoding and seeking. Rust tests cover approval consumption, task separation, persistence and bounded matches. The offline native brief fixture checks save, manual selection, pause, resume, restore and stale selection rejection with synthetic data and no provider.

Run `node scripts/armory-lifecycle.mjs` for a short synthetic preview, cancellation and cleanup check. A duration in minutes runs a longer test in one browser session. `node scripts/armory-endurance.mjs 5` checks refresh scheduling with simulated edits and visibility changes.
