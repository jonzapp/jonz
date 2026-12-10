-- The move-out record (docs/specs/house-pass.md, "Move-out record"): a House
-- Pass extra, one PDF of the house's record since someone moved in, with
-- every photo taken as proof, offered once they set a moving-out date.
--
-- apps/api draws it on /v1 (move_out_record), after the executor's checks,
-- and keeps it here for a day, at <user>/<file>.pdf, with a link that works
-- for an hour. The bucket has no policies: nobody but the server (the
-- service role) can put, see or sign anything in it. The clock clears a
-- record after a day, and deleting an account clears its folder.

insert into storage.buckets (id, name, public, avif_autodetection, file_size_limit, allowed_mime_types, type)
values ('move-out-records', 'move-out-records', false, false, 52428800, '{application/pdf}', 'STANDARD');
