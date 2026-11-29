# Decisions: Milestone 23 what's new (Tasks 37-38)

- Task 37: `lib/compare/whats-new.ts` rules 1 to 3 scan the two bodies directly (fence aware), not the unit diff. Only rules 4 and 6 use `diffUnits`. Rule 1 and 2 headings are `##` and `###` only; the first occurrence of a normalized heading counts.
- Task 37: heading text shown in a line drops closing hashes, emphasis marks and trailing `. : ! ? ; ,`, so "## Product." gives "Product", and the line adds its own full stop.
- Task 37: the people rule takes bold-led names under the nearest preceding heading of any level (`#` to `######`) whose normalized text contains people, team, leadership, panel or interviewers. A bold name counts as new only when the old text never mentions it anywhere, and as dropped only when the new text no longer mentions it anywhere. Person-row spelling wins over a bold item with the same name.
- Task 37: exported extra helpers `headingLabel`, `sectionHeadings`, `sectionChanges` so `whatsNew` can build the section exclude set from the same scan.
