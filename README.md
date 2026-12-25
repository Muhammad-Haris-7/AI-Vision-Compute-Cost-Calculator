# AI Vision Compute Cost Calculator

Estimates what it costs to run AI analysis on CCTV video, and compares the ways of doing it.
It does not analyse video and contains no AI model. Every result is an estimate, not a quote.

## Run it

You need Node.js 22.12 or newer.

    npm run setup     (first time only: installs packages and builds the screens)
    npm start         (starts the program)

Open http://localhost:4000 in Chrome, Edge or Firefox.
The first screen asks you to create the first account. It is both engineer and maintainer.

After you change anything in `client/`, run `npm run build` again.
While you are editing screens, use `npm start` in one window and `npm run dev --prefix client` in another.

## Run the tests

    npm test

## Database

Without any setting, data is kept as files in `server/data/db`.
To use MongoDB: copy `server/.env.example` to `server/.env` and set `MONGO_URL`.
The MongoDB part has NOT been run against a real MongoDB server yet. Try it before you rely on it.
Data is not moved between the two, so choose before entering real projects.

A backup file is written once a day to `server/data/backups` while the program runs (30 days kept).

## Using it from other computers

The program only listens on your own computer. To open it to others you need HTTPS:
set `HOST=0.0.0.0`, `TLS_CERT` and `TLS_KEY` in `server/.env`.

## Assistant (optional, off)

Put `ASSISTANT_API_KEY` in `server/.env`, restart, then switch it on under Catalogs, assistant.

## Before you trust a number

1. Check project S1 and one line of S6 (spec section 19) by hand. The tests show the program agrees
   with the specification, not that the specification is right.
2. Replace assumed prices with real quotes. Catalogs, attention shows what is assumed, old or missing.
3. Measure the model speeds on the real device and type them in.

## Where the specification and the program differ

See `NOTES.md`. What each file does is in `FILES.md`.
