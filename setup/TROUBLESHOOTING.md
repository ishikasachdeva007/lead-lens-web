# Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| `check_setup.py` says the meaning-matching model could not load | The ~80 MB model download from huggingface.co was blocked by the network | Run `check_setup.py` on a network that allows it, once; it is cached afterwards. Until it passes, every job gets a neutral meaning score, so the match scores mean less |
| `check_setup.py` says rapidfuzz is not working | The package is missing or broken | `venv\Scripts\python.exe -m pip install rapidfuzz==4.0.1` |
| `check_setup.py` says a reference file is missing | You add your own exclusion list; it is not part of the repository | Add your own `excluded_companies.xlsx` to `LAND AGENT`, or copy the example from `sample_data` for a trial |
| `Could not import module "main_api"` | The server was started from the wrong folder | `cd backend` first, then the start command |
| The start command just prints the path back | PowerShell needs `&` before a quoted path | Use Command Prompt, or put `&` in front |
| PowerShell will not run the commands | A Windows setting | Use Command Prompt (`cmd`) |
| `401 Unauthorized` in the server window, or bounced to the login page | Login expired (8 hours) or server restarted | Refresh the page and log in again |
| `SSL: CERTIFICATE_VERIFY_FAILED` during pip or the model download | The network inspects secure traffic | Add the `--trusted-host` flags to pip (setup step 3). For the meaning-matching model, run `check_setup.py` once on a network that allows huggingface.co; it is cached afterwards |
| `No module named 'msal'` (or any other) | A Python tool is missing from `venv` | `"...\LAND AGENT\venv\Scripts\python.exe" -m pip install -r requirements-pinned.txt` |
| Company names that should be excluded are not | `rapidfuzz` missing (name matching falls back to a cruder method silently) | Reinstall from `requirements-pinned.txt` |
| Pipeline error `'exclusion'` | An example in `examples.json` was missing a field (now fixed: the agent reads both formats) | Make sure you have the latest `openai_enricher.py` from the repository |
| "Outlook drafts were NOT created" | Microsoft Graph keys missing or expired | Renew the four `GRAPH_...` values in `.env`; leads and learning are unaffected |
| Port 3000 already in use | Another website copy is running | Close the other terminal, or answer `n` and stop it |
