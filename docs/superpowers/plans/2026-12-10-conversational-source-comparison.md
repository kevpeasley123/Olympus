# Same-model conversational source comparison

The older positively received brief gave a concrete judgment with an unsupported
premise. Recent source/history/prompt trials retrieve useful material but still
produce chores, recaps and weak qualifications. More retrieval alone is not a
proven fix. Test whether the existing simpler answer-from-sources path produces
a better conversational orientation on the same Opus model.

The debug inbox already accepts a diagnostic offered-model override, restricted
to opening-brief. Extend its validation to the existing read-only
answer-from-sources skill only. Keep unknown models and other skills refused;
do not change persisted model settings, tools, subscription gates or production
entry points. Test that boundary, build and run one native diagnostic with the
confirmed brief vision and source access, without prescribing topics. This is
not an ordinary opening brief and must not be presented as delivered product
behavior. If useful, use evidence to design a later native-brief change; do not
equate success in the simpler path with completion of the user goal.

## Observed result

The boundary regression failed then passed; all runner tests and native build
passed. Native d22c0f64 on Opus used thirteen tools in 22.608 seconds and still
returned deferred-work note-taking, a distant vote and a quality recap. Do not
replace the brief workflow. Formatting alone is not a sufficient explanation.
The diagnostic changed system/profile/context/length, so no isolated causal claim.
Next inspect source discovery summaries before another prompt change.
