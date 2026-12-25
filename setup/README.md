# Lead Lens — complete setup guide (any laptop or server)

Follow the steps in order. Commands are shown for **Windows Command Prompt**; the Mac / Linux
version is given underneath wherever it differs. Common problems are covered in
`TROUBLESHOOTING.md` in this folder. `CHECKLIST.md` is a one-page tick-list.

Lead Lens is two repositories that work together:

| Repository | What it is | Where it must go |
|---|---|---|
| `lead-lens-agent` | The decision engine: reads job postings and decides Viable / Review / Not Viable | `Documents\LAND AGENT` (exactly this name) |
| `lead-lens-web` | The website and server you use in the browser | `Documents\GitHub\lead-lens` |

Any parent folder works, as long as the two sit side by side like this:
`<folder>\LAND AGENT` and `<folder>\GitHub\lead-lens`. The server then finds the engine
automatically. To put the engine somewhere else, set an environment variable `LAND_AGENT_PATH`
to its folder.

---

## 1. Install the basics (once per computer)

| Tool | Version used | Check it worked |
|---|---|---|
| Python | 3.12 | `python --version` (Mac/Linux: `python3 --version`) |
| Node.js | 18 or newer (LTS) | `node --version` |
| Git | any recent | `git --version` |

When installing Python on Windows, tick **"Add python.exe to PATH"**.

## 2. Download the code

```
cd %USERPROFILE%\Documents
git clone https://github.com/ishikasachdeva007/lead-lens-agent.git "LAND AGENT"
mkdir GitHub
cd GitHub
git clone https://github.com/ishikasachdeva007/lead-lens-web.git lead-lens
```
Mac/Linux: the same, starting with `cd ~/Documents` (`mkdir -p GitHub`).

## 3. Install the Python tools (used by the engine and the server)
```
cd "%USERPROFILE%\Documents\LAND AGENT"
python -m venv venv
venv\Scripts\python.exe -m pip install -r requirements-pinned.txt
```
Mac/Linux:
```
cd ~/Documents/"LAND AGENT"
python3 -m venv venv
venv/bin/python -m pip install -r requirements-pinned.txt
```
If your network blocks downloads, add this to the end of the pip command:
`--trusted-host pypi.org --trusted-host files.pythonhosted.org`

On a Linux server without a graphics card, first run
`venv/bin/python -m pip install torch==2.11.0 --index-url https://download.pytorch.org/whl/cpu`
and then the command above. It avoids downloading about 2 GB of graphics-card files you do not need.

### 3b. Download the meaning-matching model (once per computer — do not skip)

The match score uses a small AI model, `all-MiniLM-L6-v2` (about 80 MB), to judge how close a
job description's meaning is to each service line. It is not in GitHub; download it with:
```
cd "%USERPROFILE%\Documents\LAND AGENT"
venv\Scripts\python.exe -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2'); print('MODEL READY')"
```
Mac/Linux: the same with `venv/bin/python` in place of `venv\Scripts\python.exe`.

It must print `MODEL READY`. It is saved in your user folder (`.cache/huggingface`) and works
offline after that.

**Why this matters:** if the model is missing, the agent does not stop: it gives every job a
neutral meaning score and carries on without any error, so the match scores mean less. The AI's
verdicts are not affected. If the download fails, do it once on a network that allows huggingface.co.

## 4. Add your keys and your company name

In the `LAND AGENT` folder, copy `.env.example` to a new file called `.env` and fill it in.
`.env` is never uploaded to GitHub.

**Your company (fill in both):**

| Setting | What it does |
|---|---|
| `COMPANY_NAME` | Your company's name. The code and `examples.json` say "Company XYZ"; this name is put in its place in the AI's instructions and in the email drafts every time the agent runs, so results and emails are exactly as if the name were written in the code. |
| `SENDER_NAME` | The name that signs the email drafts. |

To show your company name on the website too, create a file `frontend\.env.local` in
`lead-lens` (never uploaded) containing one line: `REACT_APP_COMPANY_NAME=Your Company`.

**AI (choose one):**

| Option | What to fill in | Notes |
|---|---|---|
| A. Standard OpenAI API | `OPENAI_API_KEY`, and optionally `OPENAI_MODEL` (default `gpt-4o`) | Leave all `AZURE_...` lines empty |
| B. Azure OpenAI | `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT_NAME`, `AZURE_OPENAI_API_VERSION` | Used whenever `AZURE_OPENAI_API_KEY` is filled in |

**Cost with your own OpenAI key (GPT-4o, December 2026 list prices):** up to about US$1.90 per run of
64 postings (about 53 AI calls of ~11,500 tokens in and ~700 out). Check current prices before relying on this.

**GPT-4o retirement:** OpenAI retires GPT-4o from its API on 14 January 2027, and Azure between
January and April 2027 depending on the version. After that, set a successor in `OPENAI_MODEL` (or
your Azure deployment) and compare its results with a test run (step 8.4) before relying on it.

**What the choice does to results:** the agent's rules were tuned and tested on GPT-4o.
* GPT-4o is the same model through OpenAI or Azure, so results should be close either way. The AI does
  not give exactly the same answer every time. Confirm with step 8.
* A cheaper model (for example `gpt-4o-mini`) is faster and cheaper but follows the nuanced
  rules less reliably: expect more Review results and more wrong calls.
* Free or open-source models are not supported without code changes, and results drop noticeably.
* There is no free tier for GPT-4o on the OpenAI API; it is pay-as-you-go.

**Outlook drafts (optional):** `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`,
`SENDER_EMAIL`. Without these everything works except creating Outlook drafts; Submit & Send
then shows a red "Outlook drafts were NOT created" message, which is expected.

**Login and security (optional, recommended before anyone else uses the app):**
`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SECRET_KEY` (any long random text). If left empty, the login is
`admin@example.com` / `changeme123`.

## 5. Add the reference files

The agent needs four files in the `LAND AGENT` folder:
`excluded_companies.xlsx`, `service_line_keywords.xlsx`, `service_offerings.xlsx`, `examples.json`.

`service_line_keywords.xlsx`, `service_offerings.xlsx` and `examples.json` come with the repository.
`excluded_companies.xlsx` is your own list of firms not to contact, so you add your own. For a trial,
copy the example from `sample_data` into the `LAND AGENT` folder.

**Example files in `sample_data`:** an example exclusion list made of invented company names, and
an example jobs file with six invented posts that match it, so a trial run shows exclusions working. For real
work, use your own exclusion list: a firm can only be excluded if it is on the list.

### 5b. Example run history (optional)

`sample_data\lead_lens_history.db` in `lead-lens` holds one saved run with 48 posts, so
the dashboard and History page show real results from the start. To use it, copy it **before the
first start** to `backend\lead_lens.db`. Without it, the app creates an empty database on first start.

## 6. Install the website tools
```
cd "%USERPROFILE%\Documents\GitHub\lead-lens\frontend"
npm install
```
Mac/Linux: `cd ~/Documents/GitHub/lead-lens/frontend` then `npm install`.

## 7. Start the app (two terminals, keep both open)

**Terminal 1 — server**
```
cd "%USERPROFILE%\Documents\GitHub\lead-lens\backend"
"%USERPROFILE%\Documents\LAND AGENT\venv\Scripts\python.exe" -m uvicorn main_api:app --reload --port 8000
```
Mac/Linux:
```
cd ~/Documents/GitHub/lead-lens/backend
~/Documents/"LAND AGENT"/venv/bin/python -m uvicorn main_api:app --reload --port 8000
```
Ready when it says `Application startup complete.`

**Terminal 2 — website**
```
cd "%USERPROFILE%\Documents\GitHub\lead-lens\frontend"
npm start
```
Ready when it says `Compiled successfully`. Open http://localhost:3000

**Log in:** `admin@example.com` / `changeme123`, or the `ADMIN_EMAIL` / `ADMIN_PASSWORD` you set in step 4.

These commands are for **Command Prompt**. In PowerShell, put `&` in front of a command
that starts with a quoted path.

## 8. Prove it works (first run)

Do these in order, so you never pay for a run that fails:

0. **Check the setup** (free, no AI calls):
   ```
   cd "%USERPROFILE%\Documents\LAND AGENT"
   venv\Scripts\python.exe check_setup.py
   ```
   (Mac/Linux: `venv/bin/python check_setup.py`.) It must end with `ALL CHECKS PASSED`. It
   confirms every tool is installed, the company-name matching and the meaning-matching model
   work (both fail silently otherwise), the reference files are readable, the
   keys and company name are present and the folders are where the app expects them.
1. **Check the AI key** (costs a fraction of a cent):
   ```
   cd "%USERPROFILE%\Documents\LAND AGENT"
   venv\Scripts\python.exe check_ai_connection.py
   ```
   It must say `OK`. If it says `FAILED`, fix `.env` before going further.
2. **Small trial run** (about 10 cents with GPT-4o): in the website, Run Pipeline with
   `sample_data\job_posts_small.xlsx` (3 job postings). All 3 must get a result and
   none may say "Enrichment failed".
3. **Full run**: upload your own jobs file. 64 postings take about 10–18 minutes.
   No result should say "Enrichment failed".
4. If you changed the AI model, compare its Viable / Review / Not Viable results with a
   GPT-4o run of the same file before trusting it.

## 9. Running on a server instead of a laptop

The same steps apply. Three settings differ, because the website is no longer opened on the same
machine as the server:

1. **Server address for the website:** in `frontend/.env.local` add
   `REACT_APP_API_URL=https://<your-server-address>/api` (default is `http://localhost:8000/api`).
2. **Website address allowed by the server:** in the agent's `.env` add
   `CORS_ORIGINS=https://<your-website-address>` (several can be given, separated by commas;
   default is `http://localhost:3000`).
3. **Start commands:** build the website once with `npm run build` and serve the `build` folder with
   any web server; start the server without `--reload` and open to the network:
   `venv/bin/python -m uvicorn main_api:app --host 0.0.0.0 --port 8000`.

Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SECRET_KEY` (step 4) before a server is reachable by others.

## 10. What happens when something goes wrong during a run

A run is built to finish, not to stop half-way:

| Problem | What the agent does |
|---|---|
| An AI request fails or times out | Tries again (3 attempts). If all fail, that one job is marked "Enrichment failed — manual review" and the run carries on. |
| Outlook keys missing or expired | Results are saved as normal; Submit & Send shows a red "Outlook drafts were NOT created" message. |
| Meaning-matching model missing | The run continues, with less reliable match scores. `check_setup.py` (step 8) catches this before a run. |
| Name-matching tool missing | The run continues, but some firms on the exclusion list may get through. `check_setup.py` catches this too. |
| Wrong or missing AI key | `check_ai_connection.py` (step 8) catches this before a run. |

## 11. Everyday use
Run Pipeline → review the four tabs → 👍 / 👎 (comment required) → optional TRIAL on a row
→ Submit & Send → check Outlook Drafts. History keeps every run and its feedback.
How the agent learns is described in `docs/Architecture.pdf`.

## What is never in GitHub
Keys and personal settings (`.env`, `frontend/.env.local`), installed tools (`venv`,
`node_modules`), your live database, uploaded files, and your own exclusion list and job files.
