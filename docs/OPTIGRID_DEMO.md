# OptiGrid management demo

## Scope and isolation

The `/demo` routes are a browser-only presentation using fictitious example records. The demo state is stored in its own versioned browser key and synchronized between same-origin demo windows. Demo screens do not initialize the operational React app or call `/api`; the demo HTML applies a Content Security Policy with `connect-src 'none'` as a browser-enforced safeguard. No customer message, appointment, production work order, BLOX record, or paid AI request is sent or changed. This protects the demo page itself; existing API authorization remains the server-side boundary for requests made outside the demo.

Every screen labels sample content as demonstration data. Planning and optimization results must be labeled simulated unless the actual planning engine is invoked in a separately authorized isolated environment.

## Presentation flow

1. Open `/demo/workspace` and introduce the fictional work order and its photographs.
2. Start the guided workflow. Show the quote, technical extraction, validation, and missing-information node.
3. Answer the adviser question in the inspector. The shared demo state resumes and advances to planning.
4. Review the three proposed dates and the explicitly simulated team/capacity decisions.
5. Open `/demo/klant` in a second window. Select a proposed date and observe the confirmation synchronize to the workflow, Kanban, and planning windows.
6. Show the final technician dossier. Optionally start the technician-unavailable escalation, select a prepared alternative, and reset the demo for another run.

## Three-monitor setup

Open the demo control panel and choose **Open demonstratiewerkplek**. Browser popup controls may require the user to allow the three same-origin windows once. If blocked, open `/demo/kanban`, `/demo/workspace`, and `/demo/planning` manually. All windows use the same local demo state; positioning them across monitors is manual.

## Verification record

This document records the intended scripted scenario. Update the executed test results, deployed version, screenshots, and any limitations after browser validation. A source build or health check alone does not establish that the presentation workflow passed.
