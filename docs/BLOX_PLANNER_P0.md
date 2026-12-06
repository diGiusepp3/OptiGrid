# BLOX offers in the OptiGrid Planner

## Implemented flow

The BLOX receiver stores each export below `BLOX_IMPORT_DIR/<offer-id>/<sha256>/`. In production, the default directory is `/var/lib/optigrid/blox-offers`. Keep it outside the web root and configure `BLOX_IMPORT_TOKEN` with a random value of at least 32 characters. The receiver rejects offers unless the source JSON identifies a won airco offer (status 4, type 5), the completion manifest exists, and the PDF, technical JSON, attachment manifest, and required original/annotated images match the manifest hashes and sizes.

In **Opdrachten**, use **BLOX-offertes ophalen**. The batch selector supports one offer for the initial end-to-end review and four more afterward. Reimporting an offer is idempotent by BLOX offer ID. Each dossier links the source offer JSON, the PDF, technical JSON, attachment manifest, and original plus annotated site photos. The import preserves explicit source values and does not infer a unit count or duration from a generic quantity.

If customer/site fields, product type, indoor-unit count, contact details, or a worksite photo are absent, the job is held at `wacht_op_info`; the missing values are listed in the job and an open exception. The Planner also rejects a direct run until these fields are filled. A known missing indoor-unit count is additionally shown in AI Questions. Complete jobs enter the existing serial won-offer queue and use `DeterministicConstraintScheduler`, the configured working hours and unavailable dates, existing appointments, team/warehouse stock, capacity, skills, and technician service-region restrictions. Region data that cannot be safely matched to a Belgian postal zone excludes that technician with an explicit reason.

The existing job, appointment and planning-run records feed the shared Kanban, Dashboard and Agenda views. No client message is sent by BLOX import or a planner run. Customer contact still requires the separate approval and consent workflow.

## Local verification

- `npm run lint`
- `npm run build`
- `npm test`

The BLOX storage tests use synthetic fixtures and verify complete-file hashes, winning-offer validation, attachment integrity, and explicit source-field extraction. These checks do not substitute for the requested production-data run.

## Production acceptance evidence

Record one authorized offer and then four additional offers after the production receiver and database are available. Keep customer names, phone numbers, addresses, photos, and PDF contents out of this log; record only BLOX IDs, OptiGrid references, planning-run IDs, outcomes, and timestamps.

| Batch | BLOX IDs | OptiGrid references | Run IDs / outcomes | No customer messages confirmed by |
| --- | --- | --- | --- | --- |
| Initial | Pending production access | Pending | Pending | Pending |
| Four more | Pending production access | Pending | Pending | Pending |
