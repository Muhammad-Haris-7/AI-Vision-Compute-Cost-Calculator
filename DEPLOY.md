# Put the calculator online for free

Three free services: GitHub (keeps the code), MongoDB Atlas (keeps the data), Render (runs the program).
Never send a password or the database address in a chat or e-mail, and never put them in the code.

## 1. Database (MongoDB Atlas)

1. Sign up at https://www.mongodb.com/cloud/atlas/register
2. Create a **Free** cluster. Pick a region near the one you will use on Render (for example Singapore).
3. Create a database user with a long generated password. Save it somewhere safe.
4. Under Network Access, add your current IP address.
5. Copy the Node.js connection string (starts with `mongodb+srv://`) and put your password into it.

## 2. Try it on your own PC first

1. In the `server` folder, make a file named `.env` (or add to yours) with this line:

       MONGO_URL=your connection string

2. Run `npm run setup`, then `npm start`. The window must say `Database: MongoDB`.
3. Open http://localhost:4000 and create the first account. Do this before the program is online,
   so that nobody else can claim it.
4. Under Users, make the account for your reviewer.
5. Create a project, save a version, sign out and in again. This checks the database works.

Your old local projects do not move by themselves. To move one: remove the MONGO_URL line, start,
use Export on the Projects screen, put the line back, start, and use Import.

## 3. Code (GitHub)

1. Sign up at https://github.com and install GitHub Desktop.
2. File, Add local repository, choose this folder, then create the repository when asked.
3. Commit, then Publish repository. Keep **"Keep this code private"** ticked.
4. Before publishing, check that `server/.env` and `server/data` are NOT in the list of files.

## 4. Program (Render)

1. Sign up at https://render.com with your GitHub account.
2. New, Web Service, choose this repository.
3. Settings:
   - Runtime: Node
   - Build command: `npm run setup`
   - Start command: `npm start`
   - Instance type: **Free**
4. Environment variables:

   | Name        | Value                    |
   |-------------|--------------------------|
   | MONGO_URL   | your connection string   |
   | HOST        | 0.0.0.0                  |
   | TRUST_PROXY | 1                        |

5. Create the service. Then in Render open Connect, Outbound, copy the IP ranges shown,
   and add each one under Network Access in Atlas. Without this the program cannot reach the database.
6. Open the `onrender.com` address and sign in.

## What "free" means here

- After 15 minutes without visitors the program sleeps. The next visit takes about a minute.
- Render's disk is emptied on every restart, so the daily backup files and logs there do not last.
  Use Export on the Projects screen to keep copies of important projects.
- Good for review and testing. Render advises against free services for production use.
