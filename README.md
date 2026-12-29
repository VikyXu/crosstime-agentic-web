# CrossTime AI — Open Agentic Web Demo

CrossTime AI is a standalone, static meeting planner for distributed teams. It visualizes a full day across cities, finds shared working hours, explains who bears off-hours meetings, and predicts how daylight saving changes affect recurring meetings.

This is a new, independent demo built for the [Open Agentic Web Challenge](https://github.com/cognizant-ai-labs/agentic-web). It does not connect to the CrossTime production product, private calendars, accounts, payments, or user data. It requires no build step, backend, database, or publisher-funded API.

## Architecture

```text
Visitor's browser
  └─ index.html + styles.css + app.js
       └─ Official Open Agentic Web browser runtime (runtime/, unmodified)
            ├─ agent-manifest.json → crosstime_planner.network.json
            └─ coordinator
                 ├─ timezone_expert  → resolve_cities, find_overlap, check_dst, convert_time
                 └─ fairness_advisor → find_overlap, resolve_cities, convert_time
                         └─ site-actions.js → core.js → native Intl.DateTimeFormat
```

- **coordinator**: receives the request, delegates to the specialists, and combines their findings.
- **timezone_expert**: resolves locations and calculates times, overlaps, and clock changes.
- **fairness_advisor**: examines the burden on each participant and recommends weekly rotation.

The page loads the published manifest and network through the official runtime. Other agentic websites can discover the network through `agent-manifest.json`, `links.json`, and the `.well-known/` discovery files. The read-only bridge in `bridge/` shares the same four public calculations with external callers, using independent default settings rather than the visitor's page selection.

## Four grounded actions

All actions are deterministic and read-only. In the published network they appear as `website_<action>`.

| Action | Result |
| --- | --- |
| `resolve_cities` | Resolves more than 60 cities, aliases, airport codes, or IANA identifiers to countries, time zones, current local times, and UTC offsets. |
| `convert_time` | Converts a meeting across participating cities and reports date changes such as `+1d` and `-1d`, including daylight saving gaps and repeated times. |
| `find_overlap` | Finds shared working-hour windows on a UTC day and ranks three distinct slots with 0–100 fairness scores and a weekly rotation. |
| `check_dst` | Finds clock changes within the following 30 days and compares recurring meetings fixed in UTC with meetings anchored to a city's local time. |

The timeline covers one UTC calendar day. Working hours default to 09:00–18:00 local time in every city. The fairness score combines each participant's comfort, giving extra weight to the least comfortable participant and to differences between participants. It is a planning estimate, not calendar availability. When no working-hour overlap exists, the interface identifies the alternatives as compromises.

## Zero-key and bring-your-own-key modes

**Zero-key (default):** A deterministic local decision adapter drives the same official browser runtime, published agent network, handoffs, and registered actions. It understands predefined prompts and simple requests such as `Find a 30 minute meeting for Paris, New York and Tokyo on 2027-03-09`. This mode makes no model requests and is clearly labeled as local planning.

**Bring your own key:** Open **AI settings**, choose OpenRouter, OpenAI, Otari, or a custom OpenAI-compatible endpoint that supports streaming and tool calls, and enter a model and key. Live requests go directly from the browser to that endpoint, which must allow CORS. The provider may bill the key owner. Settings and the key are stored only in `sessionStorage` for the current tab; **Switch to local mode** clears them. The site includes no publisher API key.

## Run locally

Requires Node.js 22 or newer. No dependencies need to be installed.

```bash
node scripts/serve.mjs --port 8080
```

Open <http://127.0.0.1:8080/>. The local server applies `_headers`, including public CORS headers. Serve through HTTP rather than opening `index.html` as a file, because the site uses browser modules.

Run the calculation tests:

```bash
node --test tests/*.test.mjs
```

## Verify conformance

```bash
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
node ../agentic-web/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site
```

For a zero-cost check that skips the real model request, add `--scripted-only`:

```bash
node ../agentic-web/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only
```

After deployment, run:

```bash
node ../agentic-web/conformance/check_site.mjs https://YOUR-PROJECT.pages.dev/
```

The **Protocol** button in the interface also opens the live manifest and network and lets you invoke each registered action.

## Deploy

Deploy the contents of this directory as a Cloudflare Pages static site, with no build command and the repository root as the output directory. Keep `_headers` at the deployment root so the public files send CORS headers. Do not use a host that cannot set CORS response headers for the protocol files.

## License and attribution

CrossTime AI code is licensed under the Apache License, Version 2.0. See [LICENSE](./LICENSE).

The unmodified browser runtime in `runtime/` comes from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), commit `c108374`, and is based on nsdeploy. It is used under Apache 2.0; its license and attribution are preserved in [runtime/LICENSE.txt](./runtime/LICENSE.txt) and [runtime/README.md](./runtime/README.md).
