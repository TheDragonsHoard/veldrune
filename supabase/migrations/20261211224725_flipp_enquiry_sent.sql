-- The FlyerKit enquiry has been sent, so the row it is about should say so.
-- `approved` stays false: nothing has been granted yet.
--
-- data_sources_notes_check caps notes at 1,000 characters and this row already
-- holds 667, so the record here is one short paragraph; the full message and
-- its reasoning live in docs/flyerkit-application.md.

update public.data_sources
set notes = notes || $note$

FLYERKIT ENQUIRY SENT, Dec 11, 2026: emailed contactus@flipp.com (Flipp's
published contact) asking whether FlyerKit covers a multi-retailer app, the
terms, and tokens/attribution. Follow up about Dec 25, 2026. Message:
docs/flyerkit-application.md.
$note$
where key = 'flipp';
