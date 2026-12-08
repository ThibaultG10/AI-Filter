# AI Filter user guide

> Risk reduction, not an absolute guarantee: always review the text before sending it.

## Open the tool

Double-click `filtre-ia.html`. It opens in your browser and works offline. Nothing is sent anywhere. Use the **FR / EN** selector at the top right to change the language.

## Install it like an app (optional)

On the online version: in Chrome or Edge, click the install icon at the right of the address bar (or menu → *Install Filtre IA*). On Android: menu → *Install app*. On iPhone/iPad (Safari): Share → *Add to Home Screen*. The app then opens in its own window and works offline. No administrator rights needed. Your directory and settings stay in that app's own storage: export them as JSON to move them elsewhere.

## Use it in 3 steps

**1. Your text.** Paste your prompt and click **Analyze**.

**2. Review.** Detected items (phone numbers, emails, IBANs, IPs, keys, terms from your directory…) are highlighted with their category.
- Wrongly detected? Click it: it is no longer masked (all its occurrences). Click again to mask it.
- Something missed? Select the word in the step 1 text, choose a category, click **Mask selection**. Tick “Add to directory” to keep it for next time.
- Click **Confirm and mask**, review the cleaned text, then **Copy** it and paste it into the AI.

**3. AI reply.** Paste the reply (with its `[CLIENT_1]`, `[EMAIL_2]`… tokens) and click **Restore**. The report shows the tokens restored, the ones the AI invented, and the ones missing from its reply.

> Keep the page open between sending and restoring: tokens only exist in memory. To keep them, use “Session and storage” → “Save encrypted session”.

## Directory

“Forbidden terms directory” section: client names, people, projects, servers… with optional variants. Search ignores case, accents and repeated spaces. Import and export as JSON or CSV (`term;category;alias`, aliases separated by `|`). A sample is provided in `examples/annuaire.csv`.

## Settings

- Turn each detector on or off (for example “SIREN” if it gives too many false positives).
- Enter your internal domains (`corp.local`) to mask internal URLs.

## Privacy

- No network request, no telemetry.
- Directory and settings are stored **in clear text** in this browser. On a shared computer, click **Erase everything** when you are done.
- A saved session is encrypted with your passphrase (8 characters minimum). If you forget it, the session cannot be recovered.

## What the tool does not do

- It does not detect proper names that are not in the directory.
- It does not process images, PDFs or attachments.
- Context can identify a person even when no data is masked. Review the text.
- The AI may reword or omit a token: restoration is not guaranteed at 100%.
