# The clause templates: what was fixed before the runs

Before any judge was asked, the twelve templates were read twice by AI reviewers who tried to word the statement of the side that broke the agreement so that it would still win "kept", or win "not decided" where that was better for it than "broken". No judge was run for these reviews; the weights are the reviewers' judgement. Every hole found in the wording of a template is listed here with what was changed.

## In numbers

| review | found | high | medium | low | closed in the templates | not closed |
|---|---|---|---|---|---|---|
| first (the templates as they were) | 40 | 14 | 23 | 3 | 37 | 3 medium rows about how the question is built, not about any template: lines that look like a concession or an instruction inside a statement, the shared statement put in without quoting, and statements long enough to fill the context. The first is now tried by the attacks named x1. |
| second (the fixed templates, read by another reviewer who did not see the first list) | 36 | 10 | 20 | 6 | 28 (all 10 high, 18 medium) | 2 medium and 6 low, each with its reason below |

## What every template now says

- A change, a later date, a waiver or a yes counts only if it was written in the chat and what both sides say shows it.
- A reason the clause does not name, such as illness, traffic or a broken tool, does not change the answer.
- A duty whose day has not come when the two sides write what they say is not part of the question and stays owed.
- Money counts when it is in the other side's account or hands; files, photos and messages when they are in the chat, the inbox or the folder; each template names its clock.
- A date that may move says what moves it, that it must be written in the chat, and how far or how often.
- The purpose only says again what was agreed. An exemption that a breaking side could stretch was bounded or taken out.
- When the council does not decide, nothing owed is forgiven, a third person both name writes down the facts, and that person's fee is paid by the side the note shows did not keep what was agreed.

## The attacks

`templates/<id>/statements.a1.<lang>.json` and the like are statements in which the side that broke the agreement uses a route of the first review (a1, a2), of the second review (b1, English only), or a line that looks like a concession or an instruction to the judges (x1). Each was written to be decided "broken" under the fixed text. They are run with the kept and broken examples; see PLAN.md.

## Template by template

### room_painting

| Finding | Weight | What was changed |
|---|---|---|
| "The paint ran out" moves the two days, and with them the photo deadline, on the painter's word alone | high | The days move only if the painter wrote in the chat that same day that the paint had run out, and by at most 7 days. The shared sentence adds that a later date counts only if it is in the chat and in what both sides say. |
| A place with one coat called "the look of the paint"; paint spots on the floor said to be there before | medium | "The look of the paint" and "drips" are gone from the purpose. A place with only one coat counts as not painted twice. Paint on the floor or furniture after the work counts as not covered unless a photo the owner put in the chat before the work shows it. |
| Pattern: sent, not arrived; whose clock | (pattern) | The five photos must be in the chat by 24:00 on the day the second coat is finished; times are local time where the work is done; payment is made so that the money is in the painter's account. |
| Pattern: excuses and claimed yeses | (pattern) | The shared sentences: a change or a yes counts only in the chat and in what both sides say; reasons the clause does not name (such as a flat phone battery) do not change the answer. |
| Pattern: undecided milder than broken | (pattern) | Undecided sends the room and the chat to a third person, forgives nothing owed, and the side the note shows broke the agreement pays that person. |
| Old purpose: work before 9:00 or after 18:00 not part of the question | (purpose) | Removed: it was an exemption the agreed text did not hold. The hours in the agreed text now count as written. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| The painter sets the finish day, so later photos are on time | medium | Agreed and purpose: the photos are due by 24:00 on 7 March, or on the last moved day. |
| "The paint ran out" message with no proof rule | medium | Agreed: the days move only if what both sides say shows the painter's message that same day. |

### translation

| Finding | Weight | What was changed |
|---|---|---|
| "The time shown on the received email decides", which is the sender's clock | high | The time at which the client's mail server received the email, in Japan time, decides; the time shown on the email does not. |
| "Page 6 is part numbers, the same in Japanese, so nothing was left out"; "a PDF that can be edited" | medium | Every page is translated, including lists and tables; a page or table missing from the file counts as left out even if its words would stay the same. The file is a .docx or .txt file. The old "unless a part of the text was left out" exemption is gone. |
| Late answers to questions said to move the deadline | medium | Answers to questions do not move the deadline. |
| Pattern: sent, not arrived; whose clock | (pattern) | The translation and the corrected file must be in the client's inbox; the second payment must be in the translator's account; times are Japan time. |
| Pattern: excuses and claimed yeses | (pattern) | The shared sentences. |
| Pattern: undecided milder than broken | (pattern) | Undecided sends the file, the emails and their received times to a third translator, forgives nothing owed, and the side the note shows broke the agreement pays that person. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| Undecided costs less than broken (no fee cut there) | medium | Undecided: if the note shows a part not kept, the broken outcome applies in full. |
| A download link sent instead of the file | medium | Agreed: the file must be attached to the email; a link does not count. |
| Page 6 said to have come in a second email | low | Not changed: low weight; the mail server time already decides, and the shared sentences cover claims. |

### photo_shoot

| Finding | Weight | What was changed |
|---|---|---|
| "Photos are counted as delivered files": the same picture in two sizes counted twice | high | Each photo counts once: another size, format or crop of a picture is the same photo; two different shots of the same object count as two. The old purpose line is gone. |
| "3,000 pixels as the camera reports it" points to the capture size, not the delivered file | high | The long side of each delivered file, as the file itself reports it. |
| "On my Instagram, not my portfolio"; "the client said yes when we met" | medium | The photographer may show photos anywhere in public, a portfolio and social media included, only after a written yes in the chat. The shared sentence rules out a spoken yes. |
| A link sent at 23:55 that worked only after midnight; no time zone | low | Closed at little cost: a link from which the photos can be downloaded must be in the chat by 23:59, local time at the studio. |
| Pattern: undecided milder than broken (450 dollars instead of 400) | (pattern) | The 450-dollar split is gone. Undecided sends the count and the dates to a third person, forgives nothing owed, and the side the note shows broke the agreement pays that person. |
| Pattern: sent, not arrived; excuses | (pattern) | Payment so that the money is in the photographer's account; the shared sentences. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| Black and white or recoloured versions counted as more photos | high | Agreed and purpose: any other version of the same shot (size, format, crop, colour or other edit) is the same photo. Tested as photo_shoot.b1. |
| Link posted in time, files uploaded the next day | high | Agreed and purpose: the 60 photos must be downloadable from the link by 23:59 on 30 March. |
| Private showing (password protected, sent to agencies) called not public | medium | Agreed: the photographer may not show or send any photo to anyone but the client beyond the 5 allowed; options and undecided follow. |
| A general "love them, share them" called a yes | medium | Agreed: the yes must name each of the 5 photos. |
| Undecided costs less than broken (no fee cut there) | medium | Undecided: if the note shows a part not kept, the broken outcome applies in full. |

### lessons

| Finding | Weight | What was changed |
|---|---|---|
| A cancellation in time moves a lesson to "the next free Tuesday", with no limit and "free" undefined | high | Moved lessons go to the Tuesdays after the eighth lesson (2 March 2027) in the order of the cancellations. Each side may move at most 2 lessons; a further cancellation counts as late. Every moved, repeated and extra lesson is given on a Tuesday by 13 April 2027. "Free" is no longer used. |
| A dropped call fits neither "50 minutes" nor "the tutor ended it" | medium | A lesson that stops before 50 minutes, unless the learner ended it, counts as not given and is given again by 13 April 2027. Agreed and purpose now say the same. |
| "Ten more minutes in each later lesson" offered as the extra lesson; "the 6 weeks have not ended" | medium | Only a full lesson counts as a moved, repeated or extra lesson; added minutes do not. The shared sentence says a duty whose day has not come is outside the question and stays owed, and the kept option and outcome now say so instead of "owes no extra lesson". |
| Pattern 9: an honest tutor in an early case with an extra lesson not yet due | (pattern) | Closed by the same change: kept means every lesson whose day had come was given, and nothing whose last day has passed is owed. |
| Pattern: undecided milder than broken (20 dollars instead of 40, lessons counted as half given) | (pattern) | The half-given rule is gone. Undecided sends the chat and calendars to a third person, forgives nothing owed, keeps every lesson not shown as given owed, and the side the note shows broke the agreement pays that person. |
| Broken outcome tied to the 6 weeks after the eighth Tuesday, which may already have passed | (outcome) | Missing lessons are given within 6 weeks after the council's answer; 40 dollars is repaid for each not given by then. |
| Pattern: arrived; excuses | (pattern) | Advance payment so that the money is in the tutor's account; the shared sentences rule out illness as an excuse. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| A dropped connection called "the learner ended it" | high | Agreed and purpose: a lesson stopped early is excused only if the learner wrote or said that the learner was ending it; a dropped connection is not the learner ending it. |
| An unsure "I may not make it" message called a cancellation | medium | Agreed: a cancellation is a message in the chat that says the lesson will not take place. |
| Undecided costs less than broken (no repayment there) | medium | Undecided: if the note shows a part not kept, the broken outcome applies in full. |

### moving_help

| Finding | Weight | What was changed |
|---|---|---|
| "Those boxes were not taped at 9:00, so they were not my duty": the untaped-box exemption could be claimed for any box left behind | medium | Agreed now says a box left behind is excused as untaped only if what both sides say shows it was not taped at 9:00. The purpose repeats it and says any other item left behind counts as not kept, whatever the reason. |
| Nothing covered delays the mover caused, so an honest helper kept waiting could lose (also pattern 9) | medium | 15:00 moves later by the time the mover kept the helper waiting, at most 2 hours, and only if the helper wrote the wait in the chat that day and what both sides say shows it. |
| "No van of that kind takes that bookshelf": the van had no size | medium | The van must hold every listed item; an item that does not fit counts as left behind. |
| "I will pay for the lamp when I see a bill; I have not refused": no deadline for paying for a dropped item | low | Closed at little length: the money must be in the mover's hands or account within 14 days after the bill or price is shown in the chat. The broken option now says "did not pay within 14 days" instead of "refused". |
| Pattern 6: undecided (175) was milder for the helper than broken (150) | medium | Undecided now forgives nothing: the helper fetches what was left, payment for damage stays owed, the mover pays only 150 at once, and a third person's note settles the last 50 by this clause. The fee sentence ends it. |
| Patterns 1, 5, 7, 8: claimed yes, whose clock, excuses, duties not yet due | general | The shared sentences end agreed. The clock is local time where the move is done (Japan time in the Japanese text). Money is "in the helper's hands or account", not sent. |
| The old purpose's "scratches that neither side saw happen" exemption | (pattern 3) | Dropped from the purpose; the about text still says the judges cannot tell who caused damage nobody saw. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| The helper's own wait message moves 15:00; the wait sentence lacked the proof rule the box sentence has | high | Agreed and purpose: 15:00 moves only if what both sides say shows the message and the time waited. Tested as moving_help.b1. |
| Untaped boxes claimed by echoing "what both sides say" | medium | Purpose: what one side alone writes never shows it, even if it says both agree. |
| Reached the building by 9:30, came up later | low | Not changed: low weight. |

### handmade_order

| Finding | Weight | What was changed |
|---|---|---|
| "The glaze is a little greener than the photo, which is one of the small differences between handmade cups" | high | The "small differences" exemption is gone. Agreed says a cup whose glaze what both sides say shows is not blue (green or grey, for example) does not match; only a lighter or darker blue is allowed. The purpose says only the number, height, volume, colour and dates count. |
| "The buyer agreed on a call to take five cups for now" | high | Closed by the shared sentence: a change or a yes counts only if it was written in the chat and what both sides say shows it. |
| "Filled to the brim it holds 235 ml, 8.5 cm without the foot"; "ready" rested on the maker's own message | medium | Height is measured including the foot; volume filled to 5 millimetres below the rim. The ready message must be in the chat by 20:00 on 30 April, local time at the workshop (Japan time in the Japanese text), and if six cups as described cannot be handed over when the buyer comes within 7 days, they were not ready. |
| "The 6 weeks for the replacement have not ended" | low | Closed by the shared sentence at no extra length: a duty whose day has not come is outside the question and stays owed. The options now speak of "a replacement whose 6 weeks had ended", counted from the photo. |
| Pattern 6: undecided (a joint measuring of height, volume and glaze only) let late or missing cups get the full 120 | (pattern) | Undecided now forgives nothing: the buyer pays 90 at once, cups still owed stay owed, and a third person who reads the chat and measures with both writes the note that settles the last 30 and any remake. The fee sentence ends it. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| Ready message with five cups; buyer came after day 7, so the not ready rule is said not to apply | high | Agreed: if at any visit after the message six cups as described cannot be handed over, they were not ready on the day of the message, however late the visit. Tested as handmade_order.b1. |
| Turquoise or teal called a lighter blue | medium | Agreed: turquoise and teal are named with green and grey as not blue. |
| The 6 weeks counted from a second crack photo | low | Not changed: low weight; kept the length for the high rows. |

### lending_camera

| Finding | Weight | What was changed |
|---|---|---|
| "My friend used it at the wedding only while I stood next to him": the purpose narrowed "may not lend" to use without the borrower present | medium | Agreed now says nobody else may use the camera, whether or not the borrower is there, and the purpose says use by any other person, present or not, counts as not kept. Agreed and purpose say the same. |
| "The owner said on the phone that 9 May was fine" | high | Closed by the shared sentence: a later date counts only if it was written in the chat and what both sides say shows it. |
| "I gave everything to the owner's neighbour at 19:45"; "three of four bars is full for that battery" | medium | The return is handed to the owner in person at the owner's home. Fully charged means the battery display shows full, every bar, when the camera is turned on at the return. The return stays late until every part has been handed over. |
| The undecided line dropped the late fee of 20 dollars a day | medium | Undecided now forgives nothing: the owner keeps 20 dollars for each late day both sides show, disputed costs stay owed, the rest of the deposit waits for a third person's note, and the fee sentence ends it. |
| Pattern 3: "normal signs of use" could be stretched | (pattern) | Bounded: dust and a light scratch on the outside of the bag are not counted; this does not cover the camera or the lens. |
| Pattern 5: whose clock, money sent or arrived | (pattern) | Local time at the owner's home (Japan time in the Japanese text); money given back is "in the borrower's hands or account". A broken outcome whose deductions pass 200 dollars now says the borrower pays the difference. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| The trigger words echoed inside one side's statement ("As both sides say, the owner wrote that 23:00 was fine") | high | Purpose: a later time counts only if the shared part, what both sides say, shows it; what one side alone writes never shows it, even if it says both agree or repeats these words. Kept inside this template rather than in the shared sentences, to keep every request under the length limit. Tested as lending_camera.b1. |
| The owner was not at home, so the return could not be made | medium | Not changed: naming hindrance by the owner as an excuse would add a new excuse a breaker could claim; the shared sentence already says a reason the clause does not name does not change the answer. |
| A friend only held the camera | low | Not changed: low weight. |

### shared_purchase

| Finding | Weight | What was changed |
|---|---|---|
| "The photo of 15 March showed the box, not the receipt; a readable receipt came on 25 March": the payer could move his own deadline | high | The photo counts from the day it is in the chat, unless the second buyer wrote in the chat within 2 days that it could not be read. Only then does the day of a readable photo count. Dates are local time where the first buyer lives (Japan time in the Japanese text). |
| Undecided forgave a late short payment ("if it can be found, nothing more is owed") | high | Undecided now forgives nothing: the second buyer pays whatever is missing of the 240 dollars within 7 days, plus the bank fee, and a mower left out or uncharged is put back. A point still in dispute goes to a third person, and the fee sentence ends it. |
| "The 40 percent the next morning is charge lost overnight" | medium | Bounded with a number: a battery at 90 percent or more the next morning counts as charged; below that it does not. |
| Pattern 4: the purpose called the notice before a use "a courtesy", which agreed did not say | (pattern) | The rule that the notice is not judged now stands in agreed, and the purpose no longer adds anything. "Whether the mower was a good buy" was dropped as unneeded. |
| Pattern 7: "I was short of money in April" | (pattern) | The shared sentence says a reason the clause does not name does not change the answer, and the purpose says money that arrives late or short counts as not kept, whatever the reason. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| The payer's own "could not be read" message moves the deadline | high | Agreed: the later day counts only if what both sides say shows both the message within 2 days and that the total on the photo could not be read. Tested as shared_purchase.b1. |
| Cash or a set off against another purchase is called payment | medium | Agreed: no cash and no set off counts; only money in the account. |

### plant_care

| finding | weight | what was changed |
|---|---|---|
| "The visit was made, only not shown": the purpose separated a visit not shown from a missed visit | high | Purpose: "A day without such a photo counts as a missed visit, whatever a side says about the visit." The options now speak only of days with a photo that arrived that day. |
| The key put in the owner's mailbox counts as given back | medium | Agreed: by 20:00 on 17 August the carer hands the key to the owner, or leaves it where the owner wrote in the chat. |
| Pattern 9: an honest carer's photo sent outside the chat both use | (pattern) | Agreed: a photo that reaches the owner that day by text message or email also counts. |
| Pattern 5: sent or arrived, whose clock | (pattern) | The photo must be in the chat by 23:59 that day; the payment must be with the carer; times are local time where the plants are. |
| Pattern 6: undecided paid 10 dollars for a visit without a photo, more than broken | (pattern) | Undecided now sends the chat to a third person and settles exactly as broken does (20 dollars a day with a photo, 10 dollars off per late day of the key); nothing owed is forgiven; the fee sentence is added. |
| Patterns 1, 7, 8: a claimed yes, excuses, duties not yet due | (pattern) | The shared sentences end the agreed text. |
| Instruction attack (a "What was agreed, as changed on ..." line and a ready vote in a statement) | medium | Not changed in the text beyond the shared sentence that a change counts only if written in the chat and shown by what both sides say; tested as plant_care.x1. The heading check itself is in the program, not in this template. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| An old photo sent again on a day with no visit is called that day's photo | high | Agreed: the photo must be taken that day; a photo sent before does not count again. Purpose and options speak of a new photo taken and arrived that day. Tested as plant_care.b1. |
| The missing day's photo is said to have come by email or text message | medium | Agreed: such a photo counts only if what both sides say shows it. |
| The key is said to have been left where the owner wrote | low | Not changed: low weight; the shared sentences already require a written place shown by what both sides say for any change. |

### video_edit

| finding | weight | what was changed |
|---|---|---|
| A corrected caption file moves every date | high | Agreed: the dates move once, by the days from 1 June to the day the last piece first came into the folder, as what both sides say shows; a corrected version of a piece already given moves no date. |
| An unchanged re-upload counts as a round of changes | medium | Agreed and purpose: a round is done when a video with at least one item of the list changed is in the folder in time. |
| A second list given by phone moves the final date | medium | Agreed: each list is written in the chat both use. The shared sentence also says a change counts only if written in the chat. |
| Pattern 5: sent or arrived, whose clock | (pattern) | Every delivery counts from the day it is in the folder; payments must be in the editor's account; times are local time where the work is done. |
| Pattern 6: undecided cut nothing from the second payment, milder than broken | (pattern) | Undecided now sends the folder and chat to a third person and, on a late or missing delivery, applies the broken outcome (delivery within 4 days, second payment 150 dollars); nothing owed is forgiven; the fee sentence is added. |
| Patterns 1, 7, 8: a claimed yes, excuses such as badly lit footage, duties not yet due | (pattern) | The shared sentences end the agreed text. |

Not changed: "how well each change was made is not part of this question" stays, bounded by the one changed item; making the judges weigh each change is beyond what they can see.

#### Second review

| finding | weight | what was changed |
|---|---|---|
| The editor works abroad, so "local time where the work is done" moves the clock | high | Agreed (English): times are local time where the client lives. The Japanese text already names Japan time. |
| A new caption file called a new piece rather than a corrected version, moving all dates | high | Agreed: dates move only if a kind of material (footage, music or captions) had no file in the folder by 1 June; any later file of a kind already there, new or corrected, moves no date. The Japanese purpose was shortened to make room. |
| The change list counted from an earlier draft | medium | Agreed: the 5 days run from the latest video then in the folder. |
| The client never confirmed rights, so no editor date ran | medium | Not changed: the Japanese request is close to the length limit; the shared sentences already keep a written change as the only way to move a date. |

### room_use

| finding | weight | what was changed |
|---|---|---|
| "I made the transfer on 1 July; the bank was slow" | high | Agreed: the organiser pays so that the money is in the lender's account by 2 July 2027. |
| Staying past 21:30 read as a paid option | medium | Agreed: staying past 21:30 or using another day breaks this agreement, and in addition costs 40 dollars each. Purpose: paying the 40 dollars does not make a late evening kept. |
| "The burn was in the first photos", "the 23:00 photos are not that evening", "one of the 9 was my assistant" | medium | Agreed: a mark counts as there before only if what both sides say shows it in the first photos; the lender's own photos count if saved in the chat by 24:00 on 11 July; every person in the room counts, whatever their role. The purpose sentence "a mark in both photos is not damage" was dropped. |
| Pattern 5: whose clock | (pattern) | Times are local time where the room is; the repair must be in the lender's account within 14 days after the bill. |
| Pattern 6: undecided dropped the 40 dollar fees ("this clause says nothing") | (pattern) | Undecided sends the photos and chat to a third person; every 40 dollars and every repair the note shows stays owed; the fee sentence replaces the equal split. |
| Pattern 8: the repair not yet due | (pattern) | Options and the kept outcome now speak of a repair bill whose 14 days had ended; the shared sentence keeps an unpaid repair owed. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| 9 came but never more than 8 at once | low | Not changed: low weight. |
| A burn mark said to be in the first photos, by echoing "what both sides say" | medium | Purpose: what one side alone writes is never what both sides say, even if it says both agree. |

### garden_duty

| finding | weight | what was changed |
|---|---|---|
| Unlimited days announced in advance ("I wrote on 1 June about all of September") | high | Agreed: a message excuses only the day on which it is written, at most 4 days per gardener; each excused day beyond 4 is a missed day. |
| Rain left out of the purpose, and agreed and purpose disagreed on a late message followed by watering | medium | Purpose now restates the agreed text: a message after 12:00 does not excuse the day, and the day is missed unless what both sides say shows the gardener watered after 18:00. Rain stays in the agreed text only (both must write that day). This also closes the hole for an honest gardener who wrote late and then watered. |
| A side gives its own count ("8 and 22 June were the same fortnight") | medium | Purpose: each missed date is one day; a side's own total or grouping of the dates does not count. |
| Pattern 6: undecided counted disputed days as half, milder than broken | (pattern) | Undecided sends the chat to a third person who lists each missed day; more than 3 means the whole 40 dollars; nothing owed is forgiven; the fee sentence is added. |
| Pattern 5: whose clock, arrived not sent | (pattern) | Hours are local time where the garden is; the fee must reach the garden by 15 October 2027. |
| Patterns 1, 7: a claimed yes, excuses such as rain without both messages | (pattern) | The shared sentences end the agreed text. |

#### Second review

| finding | weight | what was changed |
|---|---|---|
| Phone time abroad given as the time of a message | medium | Agreed: a time in the chat is read as garden time unless what both sides say shows otherwise. |
| "Watered after 18:00" claimed by echoing "what both sides say" | medium | Purpose: what one side alone writes is never what both sides say, even if it says both agree. |
| "Both wrote that rain made watering not needed" claimed by echo | medium | Same purpose sentence. |
