# OptiGrid design preview deployment

The authenticated `/preview/` path serves static concept snapshots for the Adaptive Intelligence Workspace and its companion pages. Express checks the existing OptiGrid session and completed-password state before serving any preview asset. Preview HTML contains explicitly illustrative sample data and makes no API requests or operational writes. It is not the production UI and does not replace existing application routes.

Pages: `index.html` (light Adaptive Workspace), `dark.html`, `dashboard.html`, `kanban.html`, `planning.html`, `opdrachten.html`, `dossier.html`, and `uitzonderingen.html`.
