# Creative Studio

The Creator Studio can queue private reports from owned Workspace documents. It discovers installed formats from the existing optional document worker, using its existing configuration and library terms. The versioned catalog declares the authorized local provider and zero external price. Image, video, audio and music entries return provider-disabled status until an approved provider and its price, license and output validator are available.

Select the owned source, format and language and submit explicitly. Refresh to see whether the job is queued, running, completed, failed or canceled. A completed job offers an attachment download to its owner. Canceling an active job aborts the local worker and discards its result. Failed jobs can be retried once with another quota admission. If a process restarts during a generation, that job becomes failed and remains eligible for explicit retry. Queued jobs resume. Deleting the source before a job starts causes that job to fail. Delete old terminal jobs explicitly.

The product retains up to 12 jobs and 2 MiB per artifact, with ten admitted attempts per UTC day. Files and queue state are held in private SQLite and are covered by its snapshot. The service runs one Studio job at a time. Generated PDF and Office containers are inspected before publication. The local integration test opened actual generated outputs with independent document readers. There is no inference or third-party connector request.

## Pinned local adapter and emergency stop

The only admitted adapter is `document-report@1`. Its fixed local worker is zero cost and existing document formats remain verified before publication. Jobs bind this adapter revision and generated artifacts retain a SHA-256 that is checked again at download. Incompatible pinned jobs fail rather than switching provider. A Guardian Studio pause rejects new work and cancels queued and running work without publishing a partial artifact. External creative providers remain disabled.
