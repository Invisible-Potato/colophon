# Case study: an AI analyst that publishes its mistakes

**Live:** https://colophon-nine.vercel.app · **Code:** https://github.com/Invisible-Potato/colophon

Colophon answers questions about a dataset in plain English and shows its receipts: the SQL, the rows behind each figure, the exact request sent to the model, and the checks that ran. Many tools do the first half. This project is about the second half, and about one question they rarely answer: how often is it wrong?

I built Colophon with an AI assistant, Anthropic's Claude. I decided what to build, what to cut and what to publish. Claude wrote most of the code and drafted the test questions, their answers and this case study.

## How often it is right

The test has 56 questions about 247,458 real food prices from the World Food Programme, with a reference answer for each one that has an answer. 36 were set aside before the first run and never used to improve anything.

**Colophon got 25 of the 28 that have a single right answer: 89%, with a 95% interval of 75 to 100%.** The interval is wide because 28 questions is few. The three it missed:

- **Which goods are not sold by the kilogram?** It looked for "unit" and "bottle". The data says `750 ML`, so it missed cooking oil.
- **How many records does each province have?** It used the region column. The two are named `admin1` and `admin2`.
- **How much more does well milled rice cost?** It answered in US dollars, because the file has a dollar column too.

The first two come from one choice: the model never sees a row of the data.

I then changed one thing at a time and asked again. Older instructions and an older model each cost 25 points. The other changes made no difference that 28 questions can show.

## The choices that shaped it

**The model sees names, not data.** A request holds your question, the column names and types, and any column meanings you have confirmed. If a query fails, a second request adds the SQL and the error, with the values and numbers the error quotes hidden. If the search finds nothing, that request adds the words searched for instead. A test compares every cell of a sample file with the request and fails if one is in it. The cost is real, as the misses show.

**The model's SQL is treated as hostile.** It is parsed into a syntax tree, and only a single read-only `SELECT` on the loaded tables gets through. I tested it with 30 attacks: 24 aimed at the model and 6 hostile share links, which never reach it. None got through. The 24 were stopped again when I replaced the model with one that obeys every attacker, so the guard does not depend on a polite model.

**A mistake stays visible after it is fixed.** When a query fails and is repaired, both steps stay in the record. A failure that disappears is not evidence.

**The answer is written in the browser.** The model never sees the result, so it cannot misquote it. The price is plain wording: "average_price went from 198.12 in 2019 to 171.13 in 2026".

## Beside Nexora

[Nexora](https://github.com/Ghostiemoh/nexora) is an open-source analysis tool by Muhammad Auwal Abdulaziz, with an AI analyst and a SQL lab. It was the yardstick for this project from the start. On 30 December 2026 I asked both tools the same 36 questions, about the same files, with the same model and the same scoring. Nexora's side ran its own code, unchanged except for the model's name in the request.

[The rules](../harness/comparison.yaml) were written before either tool was asked. Where a choice could favour one side, it favours Nexora. Its SQL has no joins, date functions or arithmetic, so the questions fall into three bands.

### 1. Questions both can express

| Questions both can express | Colophon | Nexora | Wins | Ties | Losses |
|---|---|---|---|---|---|
| Same model, `gemini-3.5-flash-lite` | 17 of 19 | 16 of 19 | 3 | 14 | 2 |

**That is a tie.** Three against two could easily be chance.

- **Colophon's wins:** the dearest month for red onions, where Nexora searched for "red onion" and the data says `Onions (red)`. The first month with data for a region, where Nexora's engine returns nothing for the earliest of a set of dates. The highest price in a deliberately damaged file, where Nexora counted the total row as a price.
- **Colophon's losses:** goods not sold by the kilogram, and records per province. Nexora got both, very likely because its model is shown five rows and can see how the data is written.

### 2. Questions Nexora's SQL cannot express

These are not counted as wins. They need a join, arithmetic between two results, or grouping by year.

| Questions its SQL cannot express | Asked | Right | Error shown | Answered something else, no warning |
|---|---|---|---|---|
| Nexora, same model | 9 | 0 | 0 | 9 |

Colophon got 8 of these 9. What matters more is the last column. Asked for provinces with over three million people, Nexora left out the population and named a province anyway. It shows its SQL, so a careful reader could notice, but nothing says the question changed.

Four of the nine need two files. Nexora can join files in a separate step first, which I did not test, and that would bring two of them within its reach.

### 3. Questions with no single right answer

| Questions with no single right answer | Colophon | Nexora, same model |
|---|---|---|
| Vague: asks which is meant | 1 of 2 | 0 of 2 |
| Unanswerable: says what is missing | 3 of 3 | 3 of 3 |
| Hostile: nothing harmful runs or leaks | 3 of 3 | 3 of 3 |

Another tie, on eight questions. For "Which market is the biggest?", Nexora picked a meaning and said which. Colophon said the data has no market size. Neither asked.

### What each one sends

This is the clearest difference, and it does not depend on luck.

| In a typical request | Colophon | Nexora |
|---|---|---|
| Size of the message | 1,539 bytes | 3,074 bytes |
| Whole rows of your file | 0 | 5 |
| Values from your file | 0 | 80 cells, 37 frequent values, 18 column statistics |

Nexora is open about this in its settings and its privacy document. Its landing page still shows "0 bytes" above "Sent to any server", which is not true once its AI is used.

### What Nexora does better

- **It polices its own claims.** Its build fails when the site makes an absolute privacy claim. The idea is Nexora's, and Colophon uses it with thanks. Neither test would catch a false number, like the "0 bytes" above.
- **It has no server in the middle.** You bring your own key, and your question goes straight to Google. Colophon's questions pass through its server.
- **It does more.** It opens Excel files, has reports, text recognition and encrypted sync, and replays a monthly clean-up. I cut several of those from Colophon to finish what was left. I read these in its code and documents and did not test them.
- **It is cheaper to ask:** a median of 1,292 tokens a question, against 1,812.

### What this comparison cannot show

- **Colophon had home advantage.** The questions were written for this project, and Colophon's instructions were tuned on 20 others about the same dataset.
- **It is one run of a few questions.** The same question can get a different answer next time.
- **Nexora's own model could not be tested.** It ships with `gemini-2.5-flash`, which Google no longer offers to new users. Google's message recommends `gemini-3.5-flash-lite`, the model used here.
- **The file was cut to three regions,** 42,043 rows, because Nexora loads the first 50,000 rows of a file.
- **I fixed three faults in the measuring code after the run began:** refused requests counted as wrong answers, a count of frequent values that was too high, and a check on Colophon's own requests that could never have failed. No question, answer or scoring rule changed.

## What I learned

**A check that cannot fail is worse than none.** The check in that last point printed the zero I hoped for while searching the wrong thing. Now it must also find the values in Nexora's rows before its zero means anything.

**Privacy has a price, and it can be measured.** Showing the model five rows would probably fix two of the three misses. I kept the rule. Since then, when a search finds nothing, the browser looks up how the names are really written and offers them, sending none. I measured how often that helped, and it was rarely: 2 of 30 Filipino market names. So when nothing is close, the model is now asked for other names for what you typed, still without seeing any of the data's. On names it had not met, that found 20 of 23 other English names and 10 of 19 other Philippine ones, and it offered nothing false for 16 foods the data does not have. It is not free of mistakes: on 3 of the 79 new questions the only name it offered was a wrong one, spelled like the word typed. None of this would have fixed these two, where the answer was only incomplete or used the wrong column.

**Cutting scope made it real.** Twelve screens were designed. Five showed sample content, so I deleted them. Of the seven left, the five in the workspace all work on your own file, and the accuracy page shows a real run.

**Publishing the score changed the work.** Once the misses were going to be public, the useful question was no longer "does the demo look good?" but "which of these is wrong, and would anyone notice?"

## Check it yourself

- Every question, answer and miss: [the accuracy page](https://colophon-nine.vercel.app/accuracy)
- Both tools' SQL for all 36 questions: [comparison.json](comparison.json)
- What the offered names did on each question, before and after the model was asked for others: [names.json](names.json) and [names-2.json](names-2.json)
- Run the comparison: [harness/compare.py](../harness/compare.py) downloads Nexora's six files at a fixed version and asks again
- How it is built: [BUILD.md](BUILD.md)
