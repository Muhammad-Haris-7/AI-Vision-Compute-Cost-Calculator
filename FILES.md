# What each file does

## engine/  (all the calculation; no screen, no database)
- data/catalog.json: the starting prices, benchmarks, use cases, warnings and assumed values
- build-catalog.js: writes catalog.json
- src/catalog.js: looks up prices and speeds, and their tags
- src/validate.js: fills defaults and checks every input
- src/plan.js: a "what to change" plan used by savings
- src/sizing.js: camera load, devices, upload speed, storage
- src/option.js: builds the month by month cost of one option
- src/evaluate.js: best, expected and worst for one option
- src/calculate.js: all options together: ranking, needs input, not possible
- src/quality.js: pixels per metre and quality verdicts
- src/warnings.js: WN-01 to WN-27
- src/savings.js: the savings search
- src/analysis.js: sensitivity, quality versus cost, insights
- src/buildplan.js: bill of materials and build plan
- cli.js: run a project file from the command line
- test/: the reference projects and tests

## server/
- src/server.js: starts the program
- src/app.js: all web addresses (API)
- src/auth.js: accounts, sign-in, lockout
- src/store.js: saving data (files or MongoDB)
- src/catalogs.js: catalog changes, change log, CSV import
- src/assistant.js: the optional assistant and its number check
- src/export.js: bill of materials as CSV and Excel
- src/jobs.js: exchange rate and daily backup
- src/util.js: small helpers
- test/api.test.js: server tests

## client/src/  (what you see)
- App.jsx: the frame, navigation, autosave
- screens/: one file per screen
- charts.jsx: charts G-01 to G-09
- Diagram.jsx: the architecture diagram
- pdf.js: PDF report and build plan PDF
- Summary.jsx: the live summary panel
- savings.worker.js, useSavings.js: run the savings search without freezing the screen
- ui.jsx, format.js, api.js, newProject.js, styles.css: shared pieces
