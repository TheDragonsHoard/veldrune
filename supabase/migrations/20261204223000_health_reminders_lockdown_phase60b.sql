-- =====================================================================
-- Veldrune: the appointment reminder log is the job's alone
-- health_appointment_reminders has row-level security and no policies, but a
-- signed-in caller could still select from it (and got an empty list). Close
-- the table itself, as app_errors is closed, so only send_health_reminders()
-- (security definer) touches it.
-- =====================================================================

revoke all on table health_appointment_reminders from anon, authenticated;
