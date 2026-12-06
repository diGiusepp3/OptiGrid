# BLOX offer receiver

The authenticated receiver at `/api/blox-import/v1` accepts the read-only export produced by the BLOX Offer Exporter. It stores one directory per offer ID and source fingerprint. It does not write to BLOX, the planner database, or the public `dist` tree.

Configure both environment variables on the OptiGrid server:

- `BLOX_IMPORT_TOKEN`: a random secret of at least 32 characters. Keep it out of Git and logs.
- `BLOX_IMPORT_DIR`: an absolute private directory outside the release and all static web roots. Give it to the OptiGrid service user with mode `0700`.

Mount the receiver before the general JSON parser so binary uploads remain readable. The receiver accepts files up to 32 MiB each, limits itself to two simultaneous requests, validates offer status/type and file formats, writes files atomically, and rejects changed content for the same source fingerprint. It exposes no file download route.

The Firefox add-on destination must be **Central** and use the matching token. The add-on asks for an explicit storage acknowledgement before starting. Start with one offer, check the server acknowledgement, then continue with the batch. The current add-on does not export linked work orders or article lines.
